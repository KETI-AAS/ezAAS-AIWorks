"""AAS 기반 데이터 카탈로그.

storage_layout 규칙대로 단계별 결과를 적재한다.
  ② 표준 데이터   standard/{model_slug}/{build_id}/data.csv | mapping-spec.json        (publish_standard)
  ③ AI-Ready      ai-ready/{model_slug}/{dataset_id}/data.csv | aas.json | mapping-spec.json  (publish)
카탈로그 = ai-ready 버킷의 aas.json 목록이다 (별도 카탈로그 DB·Iceberg 메타데이터 없음).
DB(AI Works 테이블) 기록에 실패하면 discard 로 그 단계에서 올린 파일을 지운다.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Optional

from app.mapping.schemas.build import AIReadyDataset, StandardData
from app.mapping.schemas.legacy import LegacyDataset
from app.mapping.schemas.mapping import MappingSpec
from app.mapping.schemas.requirement import RequirementSet
from app.storage_layout import BUCKETS, CONVERTED_DIR, ObjectStore, ai_ready_prefix, model_key, standard_prefix

from .aas import build_dataset_aas


class CatalogService:
    def __init__(self, store: ObjectStore):
        self.store = store

    # ------------------------------------------------------------------ 생성 시 적재 (pipeline 훅)
    def _put_json(self, bucket: str, key: str, obj: Any) -> tuple[str, int, str]:
        data = json.dumps(obj, ensure_ascii=False, indent=2, default=str).encode("utf-8")
        uri = self.store.put_bytes(bucket, key, data, "application/json")
        return uri, len(data), hashlib.sha256(data).hexdigest()

    def _layers(self, legacy: LegacyDataset, standard_uri: Optional[str]) -> dict[str, Any]:
        """단계별 위치. raw·standardized 는 화면(PR #15) 호환용 옛 이름 — legacy·legacy_converted 와 같은 값."""
        src_loc = (legacy.source_ref or {}).get("location") or legacy.source_uri
        source_layer = self.store.layer_of(src_loc)
        sp = self.store.split(src_loc) if src_loc else None
        # 커넥터가 legacy/{id}/converted/ 사본을 읽은 경우 → 원본은 legacy/{id}/original/
        converted = src_loc if sp and sp[0] == BUCKETS.legacy and f"/{CONVERTED_DIR}/" in f"/{sp[1]}" else None
        original = self.store.original_uri_for(src_loc) if converted else src_loc
        return {"source_layer": source_layer, "legacy": original, "legacy_converted": converted,
                "standard": standard_uri, "raw": original, "standardized": converted}

    def publish_standard(self, std: StandardData, spec: MappingSpec, rs: RequirementSet,
                         legacy: LegacyDataset, catalog_key: Optional[str] = None) -> dict[str, Any]:
        """② 표준 데이터 → standard/{model}/{build_id}/data.csv · mapping-spec.json"""
        bucket = BUCKETS.standard
        model_slug = model_key(catalog_key, rs.model_name, rs.aas_identifier)
        prefix = standard_prefix(model_slug, std.build_id)
        data_uri = self.store.put_file(bucket, f"{prefix}data.{std.format}", Path(std.stored_path), "text/csv")
        spec_uri, spec_bytes, spec_sha = self._put_json(bucket, f"{prefix}mapping-spec.json", spec.model_dump(mode="json"))
        return {"data_uri": data_uri, "data_bytes": Path(std.stored_path).stat().st_size,
                "spec_uri": spec_uri, "spec_bytes": spec_bytes, "spec_sha256": spec_sha,
                "prefix": self.store.uri(bucket, prefix), "model_slug": model_slug}

    def publish(self, dataset: AIReadyDataset, spec: MappingSpec, rs: RequirementSet, legacy: LegacyDataset) -> dict[str, Any]:
        """③ AI-Ready → ai-ready/{model}/{dataset_id}/data · aas.json(카탈로그) · mapping-spec.json"""
        bucket = BUCKETS.ai_ready
        model_slug = model_key(dataset.lineage.get("catalog_key"), rs.model_name, rs.aas_identifier)
        prefix = ai_ready_prefix(model_slug, dataset.ai_ready_dataset_id)
        data_uri = self.store.put_file(bucket, f"{prefix}data.{dataset.format}", Path(dataset.stored_path),
                                       "text/csv" if dataset.format == "csv" else None)
        aas_uri = self.store.uri(bucket, f"{prefix}aas.json")
        spec_uri, _, _ = self._put_json(bucket, f"{prefix}mapping-spec.json", spec.model_dump(mode="json"))
        layers = self._layers(legacy, (dataset.lineage.get("standard") or {}).get("uri"))
        env = build_dataset_aas(dataset, spec, rs, legacy, storage_uri=data_uri, aas_uri=aas_uri, layers=layers)
        _, aas_bytes, aas_sha = self._put_json(bucket, f"{prefix}aas.json", env)
        # 공통 · 특화 전처리 결과 파일(모델 입력 배열 · 생성 코드 · 검증 보고) → 같은 폴더의 preprocessing/
        preprocessing: dict[str, dict[str, Any]] = {}
        for name, local in ((dataset.lineage.get("specialized") or {}).get("artifacts_local") or {}).items():
            fp = Path(local)
            if not fp.is_file():
                continue
            ctype = {"json": "application/json", "py": "text/x-python", "npy": "application/octet-stream"}.get(fp.suffix.lstrip("."))
            uri = self.store.put_file(bucket, f"{prefix}preprocessing/{name}", fp, ctype)
            data = fp.read_bytes()
            preprocessing[name] = {"uri": uri, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "content_type": ctype}
        return {
            "preprocessing": preprocessing,
            "aas_id": env["assetAdministrationShells"][0]["id"],
            "aas_uri": aas_uri,
            "aas_bytes": aas_bytes,
            "aas_sha256": aas_sha,
            "data_uri": data_uri,
            "spec_uri": spec_uri,
            "prefix": self.store.uri(bucket, prefix),
            "model_slug": model_slug,
            "layers": layers,
        }

    def discard(self, info: dict[str, Any]) -> None:
        """publish·publish_standard 가 올린 폴더를 지운다 (DB 기록 실패 시)."""
        sp = self.store.split(info.get("prefix") or "")
        if sp and sp[1].strip("/"):
            self.store.delete_prefix(sp[0], sp[1])

    # ------------------------------------------------------------------ 조회
    def _aas_keys(self) -> list[str]:
        return [k for k in self.store.list_keys(BUCKETS.ai_ready, suffix="/aas.json")]

    def get_aas(self, dataset_id: str) -> Optional[dict]:
        for k in self._aas_keys():
            if k.endswith(f"/{dataset_id}/aas.json"):
                return json.loads(self.store.get_bytes(BUCKETS.ai_ready, k))
        return None

    def list(self, model_slug: Optional[str] = None) -> list[dict[str, Any]]:
        out = []
        for k in self._aas_keys():
            parts = k.split("/")
            if len(parts) < 3 or (model_slug and parts[0] != model_slug):
                continue
            try:
                env = json.loads(self.store.get_bytes(BUCKETS.ai_ready, k))
            except Exception:
                continue
            out.append(summarize(env, self.store.uri(BUCKETS.ai_ready, k), parts[0], parts[1]))
        return sorted(out, key=lambda e: e.get("created_at") or "", reverse=True)


def _find(elements: list[dict], *path: str) -> Optional[dict]:
    cur = elements
    el = None
    for p in path:
        el = next((e for e in cur or [] if e.get("idShort") == p), None)
        if el is None:
            return None
        cur = el.get("value") if isinstance(el.get("value"), list) else []
    return el


def _val(elements: list[dict], *path: str) -> Any:
    el = _find(elements, *path)
    return el.get("value") if el and not isinstance(el.get("value"), list) else None


def summarize(env: dict, aas_uri: str, model_slug: str, dataset_id: str) -> dict[str, Any]:
    shell = (env.get("assetAdministrationShells") or [{}])[0]
    sms = {sm.get("idShort"): sm.get("submodelElements", []) for sm in env.get("submodels", [])}
    ds, lin = sms.get("AIDatasetForManufacturing", []), sms.get("DataLineage", [])
    return {
        "dataset_id": dataset_id,
        "aas_id": shell.get("id"),
        "name": shell.get("idShort"),
        "description": next((d.get("text") for d in shell.get("description") or []), None),
        "model_slug": model_slug,
        "model_name": _val(lin, "TargetModel", "ModelName") or _val(lin, "TargetModel", "PlatformModelId"),
        "platform_model_id": _val(lin, "TargetModel", "PlatformModelId"),
        "model_aas_id": ((_find(lin, "TargetModel", "ModelAAS") or {}).get("value") or {}).get("keys", [{}])[0].get("value"),
        "record_count": _val(ds, "SizeInformation", "CompleteSize"),
        "input_features": _val(ds, "MetaData", "AdditionalInformation", "InputFeatures"),
        "target_variable": _val(ds, "MetaData", "AdditionalInformation", "TargetVariable"),
        "created_at": _val(ds, "MetaData", "AdditionalInformation", "CreatedAt"),
        "data_uri": _val(ds, "Storage"),
        "source_uri": _val(lin, "Layers", "Legacy", "Uri") or _val(lin, "Layers", "Source", "Uri"),
        "source_layer": _val(lin, "Layers", "Legacy", "Layer") or _val(lin, "Layers", "Source", "Layer"),
        "standard_uri": (_find(lin, "Layers", "Standard", "Data") or {}).get("value"),
        "spec_id": _val(lin, "MappingSpecification", "SpecId"),
        "spec_version": _val(lin, "MappingSpecification", "SpecVersion"),
        "aas_uri": aas_uri,
    }
