"""AI-Ready 데이터셋 → AAS(Asset Administration Shell) 데이터셋 인스턴스 생성.

메달리온·Iceberg 카탈로그 대신 AAS 를 데이터 카탈로그로 쓴다. 데이터셋 하나가 AAS 하나이며,
  1) AIDatasetForManufacturing  — 플랫폼 데이터셋 템플릿 (저장 위치·크기·입력/정답 변수·컬럼 통계)
  2) DataSchema                 — 컬럼별 의미·단위·자료형 + 대응 모델 입력의 semanticId (의미 태깅)
  3) DataLineage                — 원본(raw) → 표준화(standardized) → AI-Ready 계층별 위치·해시,
                                  매핑 명세(버전·해시·결정 이력), 기준 모델 AAS 참조(Pair)
로 기술한다. 모델 AAS 와는 ReferenceElement 로 연결되어 모델–데이터셋 Pair 를 이룬다.

semanticId: 1) 은 플랫폼(ezmodel-hub) 템플릿 URI 를 그대로 쓰고, 2)·3) 은 같은 네임스페이스의 확장 서브모델이다.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Iterable, Optional

from app.mapping.schemas.build import AIReadyDataset
from app.mapping.schemas.legacy import LegacyDataset
from app.mapping.schemas.mapping import MappingSpec
from app.mapping.schemas.requirement import Attr, RequirementSet

HUB = "https://ezmodel-hub.re.kr"
SM_DATASET = f"{HUB}/Submodel/AIDatasetForManufacturing/1/0"
SM_SCHEMA = f"{HUB}/Submodel/AIDatasetSchema/1/0"
SM_LINEAGE = f"{HUB}/Submodel/AIDatasetLineage/1/0"
DS_SEM = f"{HUB}/AIDatasetForManufacturing"


# ---------------------------------------------------------------------------- 요소 헬퍼
def _ref(value: str, kind: str = "GlobalReference") -> dict:
    return {"type": "ExternalReference", "keys": [{"type": kind, "value": value}]}


def _model_ref(*keys: tuple[str, str]) -> dict:
    return {"type": "ModelReference", "keys": [{"type": t, "value": v} for t, v in keys]}


_XS = {"int": "xs:int", "integer": "xs:int", "float": "xs:double", "double": "xs:double", "number": "xs:double",
       "bool": "xs:boolean", "boolean": "xs:boolean", "datetime": "xs:dateTime", "date": "xs:date"}


def _id_short(s: str) -> str:
    """AAS idShort 규칙(영문자로 시작, 영숫자·_) 에 맞게 변환."""
    out = "".join(ch if ch.isalnum() and ch.isascii() else "_" for ch in str(s)).strip("_") or "item"
    return out if out[0].isalpha() else f"c_{out}"


def prop(id_short: str, value: Any, value_type: str = "xs:string", semantic: Optional[str] = None) -> dict:
    el: dict[str, Any] = {"idShort": _id_short(id_short), "modelType": "Property", "valueType": value_type,
                          "value": None if value is None else str(value)}
    if semantic:
        el["semanticId"] = _ref(semantic)
    return el


def mlp(id_short: str, text: Optional[str], semantic: Optional[str] = None) -> dict:
    el: dict[str, Any] = {"idShort": _id_short(id_short), "modelType": "MultiLanguageProperty",
                          "value": [{"language": "ko", "text": text}] if text else []}
    if semantic:
        el["semanticId"] = _ref(semantic)
    return el


def smc(id_short: str, children: Iterable[dict], semantic: Optional[str] = None) -> dict:
    el: dict[str, Any] = {"idShort": _id_short(id_short), "modelType": "SubmodelElementCollection",
                          "value": [c for c in children if c is not None]}
    if semantic:
        el["semanticId"] = _ref(semantic)
    return el


def file_el(id_short: str, uri: Optional[str], content_type: str, semantic: Optional[str] = None) -> dict:
    el: dict[str, Any] = {"idShort": _id_short(id_short), "modelType": "File", "contentType": content_type, "value": uri}
    if semantic:
        el["semanticId"] = _ref(semantic)
    return el


def ref_el(id_short: str, target_id: Optional[str], kind: str = "AssetAdministrationShell") -> Optional[dict]:
    if not target_id:
        return None
    return {"idShort": _id_short(id_short), "modelType": "ReferenceElement", "value": _model_ref((kind, target_id))}


def _submodel(id_: str, id_short: str, semantic: str, elements: list[dict], description: str) -> dict:
    return {"modelType": "Submodel", "kind": "Instance", "id": id_, "idShort": id_short,
            "semanticId": _ref(semantic), "description": [{"language": "ko", "text": description}],
            "submodelElements": elements}


def _num(v: Optional[float]) -> str:
    if v is None:
        return "-"
    return f"{v:.6g}"


# ---------------------------------------------------------------------------- 빌더
def build_dataset_aas(
    dataset: AIReadyDataset,
    spec: MappingSpec,
    rs: RequirementSet,
    legacy: LegacyDataset,
    storage_uri: str,
    aas_uri: Optional[str] = None,
    layers: Optional[dict[str, Optional[str]]] = None,
) -> dict:
    """layers — storage_layout 기준으로 서비스가 계산한 단계별 위치:
       source_layer(legacy/landing/external), legacy(원본 위치), legacy_converted(UTF-8 사본, 업로드일 때),
       standard(② 표준 데이터 파일)."""
    did = dataset.ai_ready_dataset_id
    aas_id = f"urn:ezaas:dataset:{did}"
    created = dataset.created_at.isoformat() if isinstance(dataset.created_at, datetime) else str(dataset.created_at)
    req_by_name = {r.name: r for r in rs.inputs}
    stats = {c.column: c for c in dataset.validation.column_stats}
    entries = sorted(spec.entries, key=lambda e: e.order_index)
    used = [e for e in entries if e.source_column]
    targets = [e.input_name for e in used if (req_by_name.get(e.input_name) and req_by_name[e.input_name].role == "target")]
    inputs = [e.input_name for e in used if e.input_name not in targets]
    src = legacy.source_ref or {}
    layers = layers or {"legacy": src.get("location")}
    std = dataset.lineage.get("standard") or {}
    time_col = spec.time_column if spec.time_column in dataset.columns else None
    period = None   # 수집 기간: 시간 컬럼이 있으면 서비스가 채운다 (현재 통계는 수치형만)

    # 1) AIDatasetForManufacturing (플랫폼 템플릿)
    dataset_sm = _submodel(
        f"urn:ezaas:sm:dataset:{did}:AIDatasetForManufacturing", "AIDatasetForManufacturing", SM_DATASET,
        [
            prop("URIOfTheProduct", aas_id, semantic="0112/2///61987#ABN590#002"),
            prop("Version", dataset.version, semantic="0173-1#02-AAS354#002"),
            prop("Storage", storage_uri, semantic=f"{DS_SEM}/Storage/"),
            smc("Labeled", [
                smc("Regression" if targets else "Unlabeled", [
                    mlp("labeledescription", f"정답(목표) 변수: {', '.join(targets)}" if targets else "정답 변수 없음 (추론용)",
                        semantic=f"{DS_SEM}/labeled/"),
                ], semantic=f"{DS_SEM}/Labeled/"),
            ], semantic=f"{DS_SEM}/labeled/"),
            smc("SizeInformation", [
                prop("CompleteSize", dataset.record_count, "xs:int", f"{DS_SEM}/SizeInfo"),
                prop("ColumnCount", dataset.column_count, "xs:int", f"{DS_SEM}/SizeInfo"),
            ], semantic=f"{DS_SEM}/SizeInfo"),
            smc("MetaData", [
                prop("FileType", dataset.format.upper(), semantic=f"{DS_SEM}/MetaData"),
                smc("AdditionalInformation", [
                    prop("TargetVariable", ", ".join(targets) or None, semantic=f"{DS_SEM}/MetaData"),
                    prop("InputFeatures", ", ".join(inputs), semantic=f"{DS_SEM}/MetaData"),
                    prop("CollectionPeriod", period, semantic=f"{DS_SEM}/MetaData"),
                    prop("CreatedAt", created, "xs:dateTime"),
                ], semantic=f"{DS_SEM}/MetaData"),
            ], semantic=f"{DS_SEM}/MetaData"),
            smc("Metrics", [
                prop(f"{c}Metric", f"Min={_num(s.min)}, Max={_num(s.max)}, Mean={_num(s.mean)}, Missing={s.missing}",
                     semantic=f"{DS_SEM}/Metrics/")
                for c, s in stats.items() if c in dataset.columns
            ], semantic=f"{DS_SEM}/Metrics/"),
        ],
        "AAS 입력 요구조건 기반 매핑으로 생성된 AI-Ready 학습 데이터셋",
    )

    # 2) DataSchema — 컬럼별 의미 (모델 입력 개념의 semanticId 로 태깅)
    columns = []
    for e in used:
        r = req_by_name.get(e.input_name)
        out_col = e.transform.output_column if e.transform else e.input_name
        unit = r.attr(Attr.UNIT).value if r else None
        concept = str(r.attr(Attr.CONCEPT).value).replace("_", " ") if r and r.attr(Attr.CONCEPT).known else None
        dtype = (e.transform.target_dtype if e.transform else None) or (r.attr(Attr.DATA_TYPE).value if r else None)
        conv = e.transform.unit_conversion if e.transform else None
        col = smc(out_col, [
            prop("ColumnName", out_col),
            prop("Role", "target" if e.input_name in targets else "input"),
            prop("Concept", concept),
            prop("Unit", unit),
            prop("DataType", dtype),
            prop("SourceColumn", e.source_column),
            prop("UnitConversion",
                 f"{conv.source_unit} → {conv.target_unit}: y = x × {conv.scale:g} + {conv.offset:g}"
                 if conv and not conv.is_identity else None),
        ], semantic=e.target_semantic_id or (r.semantic_id if r else None))
        columns.append(col)
    schema_sm = _submodel(f"urn:ezaas:sm:dataset:{did}:DataSchema", "DataSchema", SM_SCHEMA,
                          [smc("Columns", columns)] + ([prop("TimeColumn", time_col)] if time_col else []),
                          "컬럼 구조와 의미 — 각 컬럼은 대응 모델 입력의 semanticId 로 태깅된다")

    # 3) DataLineage — 계층·명세·모델 참조
    decisions = [
        smc(e.input_name, [
            prop("SourceColumn", e.source_column),
            prop("Decision", e.confirmation.decision_type.value if hasattr(e.confirmation.decision_type, "value")
                 else e.confirmation.decision_type),
            prop("DecidedBy", e.confirmation.decided_by),
            prop("DecidedAt", e.confirmation.decided_at.isoformat(), "xs:dateTime"),
            prop("AcknowledgedMismatches", "; ".join(e.confirmation.acknowledged_mismatches) or None),
        ])
        for e in entries
    ]
    lineage_sm = _submodel(
        f"urn:ezaas:sm:dataset:{did}:DataLineage", "DataLineage", SM_LINEAGE,
        [
            smc("Layers", [
                smc("Legacy", [   # ① 레거시 데이터
                    prop("Layer", layers.get("source_layer")),
                    prop("Uri", layers.get("legacy")),
                    prop("ConvertedUri", layers.get("legacy_converted")),
                    prop("Note", "업로드 원본(original)과 UTF-8 CSV 사본(converted)" if layers.get("legacy_converted") else
                         "저장소 원천을 직접 읽음"),
                    prop("Pattern", src.get("pattern")),
                    prop("FileCount", src.get("file_count"), "xs:int"),
                    prop("TotalBytes", src.get("total_bytes"), "xs:long"),
                    prop("ManifestHash", src.get("manifest_hash")),
                ]),
                smc("Standard", [   # ② 표준 데이터 = 시맨틱 매핑 + 공통 전처리
                    file_el("Data", layers.get("standard"), "text/csv"),
                    prop("ContentHash", std.get("content_hash")),
                    prop("RecordCount", std.get("record_count"), "xs:int"),
                    prop("Note", "확정한 매핑 명세로 추출·변환하고 공통 전처리를 마친 표"),
                ]),
                smc("AIReady", [   # ③ AI-Ready = 특화 전처리
                    file_el("Data", storage_uri, "text/csv" if dataset.format == "csv" else "application/octet-stream"),
                    prop("ContentHash", dataset.content_hash),
                    prop("RecordCount", dataset.record_count, "xs:int"),
                ]),
            ]),
            smc("MappingSpecification", [
                prop("SpecId", spec.spec_id),
                prop("SpecVersion", spec.version, "xs:int"),
                prop("SpecHash", spec.spec_hash),
                prop("ParentSpecId", spec.parent_spec_id),
                prop("RequirementHash", rs.content_hash),
                smc("Decisions", decisions),
            ]),
            smc("TargetModel", [
                prop("PlatformModelId", dataset.lineage.get("catalog_key")),
                prop("ModelName", rs.model_name),
                prop("ModelVersion", rs.model_version),
                ref_el("ModelAAS", rs.aas_identifier),
                ref_el("ModelNameplateSubmodel", rs.submodel_id, "Submodel"),
            ]),
            smc("Validation", [
                prop("Passed", str(dataset.validation.passed).lower(), "xs:boolean"),
                *[prop(k, str(v).lower(), "xs:boolean") for k, v in dataset.validation.checks.items()],
            ]),
            file_el("AASDocument", aas_uri, "application/json"),
        ],
        "데이터 계보 — 레거시 → 표준 → AI-Ready 3단계 위치와 매핑 명세, 기준 모델(Pair) 참조",
    )

    submodels = [dataset_sm, schema_sm, lineage_sm]
    return {
        "assetAdministrationShells": [{
            "modelType": "AssetAdministrationShell",
            "id": aas_id,
            "idShort": _id_short(dataset.name),
            "description": [{"language": "ko", "text": f"{rs.model_name or '모델'} 학습용 AI-Ready 데이터셋 ({legacy.name})"}],
            "assetInformation": {"assetKind": "Instance", "globalAssetId": f"urn:ezaas:asset:dataset:{did}"},
            "derivedFrom": _model_ref(("AssetAdministrationShell", rs.aas_identifier)) if rs.aas_identifier else None,
            "submodels": [_model_ref(("Submodel", sm["id"])) for sm in submodels],
        }],
        "submodels": submodels,
        "conceptDescriptions": [],
    }
