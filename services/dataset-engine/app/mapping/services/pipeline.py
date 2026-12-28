"""서비스 오케스트레이션: 사용자 확인부(8절) · 매핑·변환 명세 구성부(9절) · 생성/재사용(10~11절).

흐름
  1. parse_requirements      AAS → 모델 입력 요구조건
  2. register_legacy         레거시 데이터 수집·분석(원본 보존)
  3. create_build            Top-K 후보 검색 → 요구조건 기반 적합성 판단 → 우선 추천
  4. review / apply_decisions 추천 근거 제공, 수락/다른 후보 선택/정보 보완(재판단)
  5. confirm                 확정 매핑 → 매핑 명세(MappingSpec)
  6. generate                명세 기반 추출·변환·검증 → AI-Ready 데이터셋
  7. reuse_spec              동일 구조 데이터에 기존 명세 재사용, 변경 영향 항목 재검토
"""
from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path
from datetime import datetime, timezone
from typing import Any, Callable, Optional

import pandas as pd

from app.mapping.config import Settings
from app.mapping.core import dataset_builder, legacy_analyzer
from app.mapping.core.aas_parser import dataset_target_variable, parse_requirements, requirement_hash
from app.mapping.core.embedding import build_embedding_provider
from app.mapping.core.evaluator import ATTR_LABEL_KO, Evaluator, norm_name
from app.mapping.core.retriever import resolve_top_k, retrieve_top_k, similarity_for
from app.mapping.core.semantic import (
    SemanticContext,
    SemanticDictionary,
    build_interpreter,
    build_knowledge_graph,
)
from app.mapping.schemas.build import (
    AIReadyDataset,
    BuildStep,
    DatasetBuild,
    FeasibilityReport,
    GenerateRequest,
    InputFeasibility,
    StandardData,
    ValidationReport,
)
from app.mapping.schemas.candidate import CandidateEvaluation, CheckStatus, Feasibility, InputCandidates, Tier, UnitConversion
from app.mapping.schemas.legacy import ColumnMetadataInput, LegacyDataset
from app.mapping.schemas.mapping import (
    ConfirmationInfo,
    DecisionRequest,
    DecisionType,
    InputMappingState,
    MappingEntry,
    MappingSpec,
    PreviewRow,
    ReviewItem,
    ReviewResponse,
    SourceInfo,
    TargetInfo,
    TransformSpec,
    UserDecision,
)
from app.mapping.schemas.requirement import Attr, ModelInputRequirement, ReferenceProfile, RequirementSet
from app.aiworks import make_repository
from app.preprocessing import specialized
from app.common.errors import DecisionError, NotFound, NotReady  # noqa: F401  (기존 import 경로 호환)


def _now() -> datetime:
    return datetime.now(timezone.utc)


VERDICT_LABEL = {
    "feasible": "가능",
    "conditional": "조건부 가능",
    "infeasible": "불가",
    "undeterminable": "판단 불가",
}
_LOW_INTERPRETABILITY = 0.2


def _verdict(items: list[InputFeasibility], interpretability: float) -> str:
    st = {i.feasibility for i in items}
    if Feasibility.MISSING in st:
        # 컬럼 대부분이 해석되지 않으면(예: 익명화된 컬럼명) '없음' 을 단정할 수 없다
        return "undeterminable" if interpretability < _LOW_INTERPRETABILITY else "infeasible"
    if Feasibility.UNDETERMINABLE in st:
        return "undeterminable"
    if st <= {Feasibility.MATCHED}:
        return "feasible"
    return "conditional"


def _verdict_summary(inputs, targets, inference, training, interp) -> str:
    def names(items, *fs):
        return ", ".join(i.name for i in items if i.feasibility in fs)

    n_ok = sum(1 for i in inputs if i.feasibility in (Feasibility.MATCHED, Feasibility.PROBABLE, Feasibility.AMBIGUOUS))
    parts = [f"모델 입력 {len(inputs)}개 중 {n_ok}개 대응 컬럼 확인 → 추론 {VERDICT_LABEL[inference]}"]
    if missing := names(inputs, Feasibility.MISSING):
        label = "대응 컬럼 미확인" if interp < _LOW_INTERPRETABILITY else "없음"
        parts.append(f"{label}: {missing}")
    if unknown := names(inputs, Feasibility.UNDETERMINABLE):
        parts.append(f"판단 불가: {unknown}")
    if check := names(inputs, Feasibility.PROBABLE, Feasibility.AMBIGUOUS):
        parts.append(f"확인 필요: {check}")
    if training:
        t_ok = names(targets, Feasibility.MATCHED, Feasibility.PROBABLE, Feasibility.AMBIGUOUS)
        parts.append(f"정답 컬럼 {t_ok or '미확인'} → 학습 {VERDICT_LABEL[training]}")
    if interp < _LOW_INTERPRETABILITY:
        parts.append(f"원천 컬럼 중 의미를 해석한 비율 {interp:.0%} — 컬럼 설명·단위 메타데이터 보완 필요")
    return " / ".join(parts)


class MappingService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.dictionary = SemanticDictionary.load(settings.extra_dictionaries)
        self.kg = build_knowledge_graph(
            self.dictionary, settings.kg_backend,
            uri=settings.neo4j_uri, user=settings.neo4j_user, password=settings.neo4j_password,
        )
        self.interpreter = build_interpreter(settings.interpreter_backend, self.dictionary, self.kg)
        self.ctx = SemanticContext(self.dictionary, self.kg, self.interpreter)
        self.embedding = build_embedding_provider(settings.embedding_backend, settings.embedding_model)
        self.evaluator = Evaluator(self.dictionary, self.kg, settings.allow_numeric_string_cast,
                                   settings.candidate_noise_floor)
        # AIWORKS_DATABASE_URL 이 있으면 AI Works 테이블에도 단계별로 기록 (없으면 파일만)
        self.repo = make_repository(settings.data_dir)
        self._df_cache: dict[str, pd.DataFrame] = {}
        # connection_type → (legacy dataset, 필요한 컬럼) → DataFrame. 커넥터 기반 원천은 생성 시
        # 매핑 명세의 컬럼만 원천에서 추출한다 (app.ingestion 이 등록).
        self.source_loaders: dict[str, Callable[[LegacyDataset, list[str]], pd.DataFrame]] = {}
        # AI-Ready 생성 직후 호출 (dataset, spec, requirements, legacy) → 카탈로그 정보 dict (app.catalog 가 등록)
        self.post_generate_hooks: list[Callable[..., Optional[dict]]] = []
        # 표준 데이터 생성 직후 호출 (standard, spec, requirements, legacy, catalog_key) → 저장 위치 dict (app.catalog 가 등록)
        self.standard_hooks: list[Callable[..., Optional[dict]]] = []
        # DB 기록 실패 시 그 단계에서 올린 파일 정리 (저장 위치 dict) (app.catalog 가 등록)
        self.discard_hooks: list[Callable[[dict], None]] = []
        self._std_cache: dict[str, pd.DataFrame] = {}
        self.store: Any = None  # 객체 저장소 (app.ingestion 이 연결) — 직접 업로드 원본을 legacy 버킷에

    def register_source_loader(self, connection_type: str,
                               loader: Callable[[LegacyDataset, list[str]], pd.DataFrame]) -> None:
        self.source_loaders[connection_type] = loader

    # ===================================================================== 조회 헬퍼
    def get_requirements(self, rid: str) -> RequirementSet:
        r = self.repo.load("requirements", rid)
        if not r:
            raise NotFound(f"requirement set {rid}")
        return r

    def get_legacy(self, lid: str) -> LegacyDataset:
        r = self.repo.load("legacy", lid)
        if not r:
            raise NotFound(f"legacy dataset {lid}")
        return r

    def get_build(self, bid: str) -> DatasetBuild:
        r = self.repo.load("builds", bid)
        if not r:
            raise NotFound(f"build {bid}")
        return r

    def get_spec(self, sid: str) -> MappingSpec:
        r = self.repo.load("specs", sid)
        if not r:
            raise NotFound(f"spec {sid}")
        return r

    def get_dataset(self, did: str) -> AIReadyDataset:
        r = self.repo.load("datasets", did)
        if not r:
            raise NotFound(f"dataset {did}")
        return r

    def load_df(self, lds: LegacyDataset) -> pd.DataFrame:
        if lds.legacy_dataset_id not in self._df_cache:
            if not lds.stored_path:
                raise NotFound("원천 데이터 파일이 보존되어 있지 않습니다")
            self._df_cache[lds.legacy_dataset_id] = legacy_analyzer.read_table(lds.stored_path, lds.file_format or "csv")
        return self._df_cache[lds.legacy_dataset_id]

    # ===================================================================== 1. 요구조건
    def parse_requirements(self, env: dict, include_targets: bool = False) -> RequirementSet:
        rs = parse_requirements(env, self.ctx, include_targets)
        if sum(r.role == "target" for r in rs.inputs) > 1:  # 출력이 하나면 그 출력이 정답이라 더 볼 것이 없다
            target = self._contract_target(rs) or dataset_target_variable(env)
            if target:
                rs = parse_requirements(env, self.ctx, include_targets, target_name=target)
        self.repo.save("requirements", rs.requirement_set_id, rs)
        # 모델 AAS 원문 — ③ 공통 · 특화 전처리(전처리 에이전트)가 입력 명세(AIModelNameplate Inputs)를 여기서 읽는다
        env_dir = self.repo.root / "requirements_env"
        env_dir.mkdir(parents=True, exist_ok=True)
        (env_dir / f"{rs.requirement_set_id}.json").write_text(json.dumps(env, ensure_ascii=False), encoding="utf-8")
        self.repo.log("requirements.parsed", "requirement_set", rs.requirement_set_id,
                      {"inputs": [r.name for r in rs.inputs], "hash": rs.content_hash, "warnings": rs.warnings})
        return rs

    def _contract_target(self, rs: RequirementSet) -> Optional[str]:
        """등록된 모델의 학습 계약이 정한 정답 열 이름. DB 를 쓰지 않거나 계약이 아직 없으면 None."""
        recorder = getattr(self.repo, "recorder", None)
        return recorder.train_target(rs) if recorder else None

    def attach_reference_profile(self, rid: str, data: bytes, filename: str,
                                 column_map: Optional[dict[str, str]] = None) -> RequirementSet:
        """모델 학습 데이터셋 → 입력항목별 값 분포(참조 프로파일). 이후 후보의 값 범위 판단 기준이 된다.
        컬럼은 column_map{입력명: 컬럼} > 입력명/idShort 와 같은 이름 순으로 찾는다."""
        rs = self.get_requirements(rid)
        df = legacy_analyzer.read_table(data, legacy_analyzer.detect_format(filename))
        column_map = column_map or {}
        by_norm = {norm_name(c): str(c) for c in df.columns}
        unmatched, inputs = [], []
        for r in rs.inputs:
            col = column_map.get(r.name) or column_map.get(r.input_id) \
                or by_norm.get(norm_name(r.name)) or by_norm.get(norm_name(r.id_short))
            if col is not None and col not in df.columns:
                raise ValueError(f"column_map 의 '{col}' 이(가) 참조 데이터셋에 없습니다")
            values = pd.to_numeric(df[col], errors="coerce").dropna() if col else pd.Series(dtype=float)
            if values.empty:
                unmatched.append(r.name)
                inputs.append(r.model_copy(update={"reference_profile": None}))
                continue
            unit = r.attr(Attr.UNIT)
            inputs.append(r.model_copy(update={"reference_profile": ReferenceProfile(
                source=filename, column=col, unit=str(unit.value) if unit.known else None, count=int(len(values)),
                min=float(values.min()), max=float(values.max()), mean=float(values.mean()), std=float(values.std(ddof=0)),
                p05=float(values.quantile(0.05)), p95=float(values.quantile(0.95)),
            )}))
        warnings = [w for w in rs.warnings if not w.startswith("참조 데이터셋")]
        if unmatched:
            warnings.append(f"참조 데이터셋 {filename} 에서 값을 찾지 못한 입력: {', '.join(unmatched)} (column_map 으로 지정 가능)")
        rs = rs.model_copy(update={"inputs": inputs, "reference_dataset": filename, "warnings": warnings})
        self.repo.save("requirements", rs.requirement_set_id, rs)
        self.repo.log("requirements.reference_profile", "requirement_set", rid,
                      {"file": filename, "matched": [r.name for r in inputs if r.reference_profile], "unmatched": unmatched})
        return rs

    # ===================================================================== 2. 레거시
    def register_legacy(self, data: bytes, filename: str, metadata: Any = None, name: Optional[str] = None) -> LegacyDataset:
        tmp_id = f"lds_{uuid.uuid4().hex[:12]}"
        raw_path = self.repo.raw_path(tmp_id, filename)
        raw_path.write_bytes(data)  # 원천 보존 (서비스 작업 사본)
        original_uri = self._store_original(tmp_id, filename, data)
        ds, df = legacy_analyzer.analyze_legacy_file(self.ctx, data, filename, metadata, name=name, stored_path=str(raw_path))
        ds.legacy_dataset_id = tmp_id
        if original_uri:  # 분석기는 파일 이름을 넣는다 → 저장소의 원본 위치로
            ds.source_uri = original_uri
        self._df_cache[tmp_id] = df
        self.repo.save("legacy", tmp_id, ds)
        self.repo.log("legacy.registered", "legacy_dataset", tmp_id,
                      {"file": filename, "rows": ds.record_count, "columns": ds.column_count, "schema_hash": ds.schema_hash})
        return ds

    def _store_original(self, upload_id: str, filename: str, data: bytes) -> Optional[str]:
        """직접 업로드한 원본도 legacy/{id}/original/ 에 두고, DB 기록이 켜져 있으면 storage_object 로 남긴다."""
        if self.store is None:
            return None
        from app.storage_layout import BUCKETS, original_key

        name = Path(filename).name
        key = original_key(upload_id, name)
        uri = self.store.put_bytes(BUCKETS.legacy, key, data)
        recorder = getattr(self.repo, "recorder", None)
        if recorder is not None:
            try:
                recorder.record_upload(upload_id, BUCKETS.legacy, [{
                    "key": key, "name": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}])
            except Exception:
                self.store.delete_prefix(BUCKETS.legacy, f"{upload_id}/")
                raise
        return uri

    def register_legacy_frame(
        self,
        df: pd.DataFrame,
        name: str,
        metadata: Any = None,
        *,
        connection_type: str,
        source_uri: Optional[str],
        content_hash: Optional[str],
        record_count: int,
        source_ref: Optional[dict] = None,
    ) -> LegacyDataset:
        """커넥터가 읽은 샘플 DataFrame 으로 레거시 데이터셋 등록. 원천 전체는 원래 위치에 두고,
        샘플만 분석·미리보기용으로 보관한다. 생성 시에는 source_loaders 로 원천에서 다시 추출한다."""
        lid = f"lds_{uuid.uuid4().hex[:12]}"
        sample_path = self.repo.raw_path(lid, "sample.parquet")
        df.to_parquet(sample_path, index=False)
        if isinstance(metadata, dict) and all(isinstance(v, ColumnMetadataInput) for v in metadata.values()):
            meta = metadata
        else:
            meta = legacy_analyzer.parse_column_metadata(metadata)
        cols, time_col = legacy_analyzer.analyze_dataframe(self.ctx, df, meta)
        ds = LegacyDataset(
            legacy_dataset_id=lid, name=name, source_uri=source_uri, connection_type=connection_type,
            file_format="parquet", stored_path=str(sample_path), content_hash=content_hash,
            record_count=int(record_count), column_count=int(df.shape[1]), columns=cols, time_column=time_col,
            source_ref=source_ref,
        )
        ds.schema_hash = legacy_analyzer.schema_hash(cols)
        self._df_cache[lid] = df
        self.repo.save("legacy", lid, ds)
        self.repo.log("legacy.registered", "legacy_dataset", lid, {
            "source": source_uri, "connection_type": connection_type, "sample_rows": int(len(df)),
            "rows": int(record_count), "columns": ds.column_count, "schema_hash": ds.schema_hash,
        })
        return ds

    def _source_frame(self, ds: LegacyDataset, spec: MappingSpec) -> pd.DataFrame:
        """생성용 원천 데이터: 커넥터 원천이면 명세에 있는 컬럼(+시간 컬럼)만 원천에서 추출, 아니면 보존 파일."""
        loader = self.source_loaders.get(ds.connection_type)
        if loader is None:
            return self.load_df(ds)
        cols = [e.source_column for e in spec.entries if e.source_column]
        if spec.time_column:
            cols.append(spec.time_column)
        return loader(ds, list(dict.fromkeys(cols)))

    def supplement_column(self, lid: str, column: str, supplement: ColumnMetadataInput, actor: str | None = None) -> LegacyDataset:
        ds = self.get_legacy(lid)
        if not ds.column(column):
            raise NotFound(f"column {column}")
        ds = legacy_analyzer.reanalyze_with_supplement(self.ctx, ds, self.load_df(ds), column, supplement)
        self.repo.save("legacy", lid, ds)
        self.repo.log("legacy.column_supplemented", "legacy_dataset", lid,
                      {"column": column, "supplement": supplement.model_dump(exclude_none=True)}, actor)
        return ds

    # ===================================================================== 3. 후보 검색·판단
    def _generate_candidates(self, rs: RequirementSet, ds: LegacyDataset, top_k: int) -> dict[str, InputCandidates]:
        retrieved = retrieve_top_k(self.embedding, rs.inputs, ds.columns, top_k, min_similarity=self.settings.min_similarity)
        return {r.input_id: self.evaluator.rank_candidates(r, retrieved.get(r.input_id, []), top_k) for r in rs.inputs}

    def create_build(self, requirement_set_id: str, legacy_dataset_id: str, top_k: Optional[int] = None) -> DatasetBuild:
        rs = self.get_requirements(requirement_set_id)
        ds = self.get_legacy(legacy_dataset_id)
        k = resolve_top_k(top_k, ds.column_count, self.settings.default_top_k)
        build = DatasetBuild(
            build_id=f"bld_{uuid.uuid4().hex[:12]}",
            requirement_set_id=rs.requirement_set_id,
            legacy_dataset_id=ds.legacy_dataset_id,
            top_k=k,
            candidates=self._generate_candidates(rs, ds, k),
            states={r.input_id: InputMappingState(input_id=r.input_id) for r in rs.inputs},
        )
        build.feasibility = self.assess_feasibility(rs, ds, build.candidates)
        self.repo.save("builds", build.build_id, build)
        self.repo.log("build.created", "dataset_build", build.build_id, {
            "requirement_set_id": rs.requirement_set_id, "legacy_dataset_id": ds.legacy_dataset_id, "top_k": k,
            "primary": {i: c.primary for i, c in build.candidates.items()},
            "feasibility": {"inference": build.feasibility.inference, "training": build.feasibility.training},
        })
        return build

    def get_feasibility(self, build_id: str) -> FeasibilityReport:
        build = self.get_build(build_id)
        if build.feasibility is None:  # 이전 버전에서 만든 빌드
            build.feasibility = self.assess_feasibility(
                self.get_requirements(build.requirement_set_id), self.get_legacy(build.legacy_dataset_id), build.candidates)
        return build.feasibility

    def assess_feasibility(self, rs: RequirementSet, ds: LegacyDataset, candidates: dict[str, InputCandidates]) -> FeasibilityReport:
        filled = [c for c in ds.columns if c.profile.inferred_dtype != "empty"]
        interp = round(sum(1 for c in filled if c.attr(Attr.CONCEPT).known) / len(filled), 3) if filled else 0.0
        items = []
        for r in rs.inputs:
            ic = candidates[r.input_id]
            col = ic.primary or ic.suggested
            ev = next((e for e in ic.candidates if e.column_name == col), None)
            notes = list(ev.needs_confirmation) if ev else []
            if ic.feasibility == Feasibility.AMBIGUOUS:
                close = [e.column_name for e in ic.candidates if e.column_name != col][:2]
                notes.insert(0, f"비슷한 후보가 여럿 — {col} / {', '.join(close)} 중 선택 필요")
            elif ic.feasibility == Feasibility.MISSING and ic.candidates:
                notes.append("후보는 있으나 모두 불일치: " + "; ".join(
                    f"{e.column_name}({'; '.join(e.mismatches)[:80]})" for e in ic.candidates[:2]))
            items.append(InputFeasibility(input_id=r.input_id, name=r.name, role=r.role,
                                          feasibility=ic.feasibility, column=col, notes=notes))
        inputs = [i for i in items if i.role != "target"]
        targets = [i for i in items if i.role == "target"]
        inference = _verdict(inputs, interp)
        training = _verdict(inputs + targets, interp) if targets else None
        return FeasibilityReport(
            inference=inference,
            inference_label=VERDICT_LABEL[inference],
            training=training,
            training_label=VERDICT_LABEL[training] if training else None,
            column_interpretability=interp,
            summary=_verdict_summary(inputs, targets, inference, training, interp),
            inputs=items,
        )

    # ===================================================================== 4. 사용자 확인
    def _eval_column(self, req: ModelInputRequirement, ds: LegacyDataset, column: str) -> CandidateEvaluation:
        col = ds.column(column)
        if not col:
            raise DecisionError(f"컬럼 '{column}' 이(가) 레거시 데이터에 없습니다")
        return self.evaluator.evaluate(req, col, similarity_for(self.embedding, req, col), 0)

    def _transform_for(self, req: ModelInputRequirement, ds: LegacyDataset, ev: CandidateEvaluation, state: InputMappingState) -> TransformSpec:
        col = ds.column(ev.column_name)
        src_dtype = col.profile.inferred_dtype if col else "unknown"
        target_dtype = req.attr(Attr.DATA_TYPE).value or (col.attr(Attr.DATA_TYPE).value if col else None) or "string"
        conv = ev.unit_conversion
        req_unit = req.attr(Attr.UNIT).value
        if conv is None and req_unit and state.supplemented.get("unit_assumption") == req_unit:
            q = req.attr(Attr.QUANTITY).value or "unknown"
            conv = UnitConversion(source_unit=req_unit, target_unit=req_unit, quantity=str(q), scale=1.0)
        return TransformSpec(source_dtype=src_dtype, target_dtype=str(target_dtype), unit_conversion=conv, output_column=req.name)

    def _blocking_for(self, req: ModelInputRequirement, ev: CandidateEvaluation, state: InputMappingState) -> list[str]:
        """처리 조건 미해결 → 생성 보류 사유."""
        issues = []
        unit_chk = next(c for c in ev.checks if c.attribute == Attr.UNIT)
        if req.attr(Attr.UNIT).known and unit_chk.status == CheckStatus.INSUFFICIENT and state.supplemented.get("unit_assumption") is None:
            issues.append(f"[{req.name}] 원천 단위 미확인 — 단위 보완 또는 '요구 단위와 동일' 승인 필요")
        if unit_chk.status == CheckStatus.MISMATCH:
            issues.append(f"[{req.name}] 단위 변환 불가 — 처리 조건을 정의할 수 없음 ({unit_chk.message})")
        dt = next(c for c in ev.checks if c.attribute == Attr.DATA_TYPE)
        if dt.status == CheckStatus.MISMATCH:
            issues.append(f"[{req.name}] 자료형 변환 불가 ({dt.message})")
        return issues

    def _apply_one(self, build: DatasetBuild, rs: RequirementSet, ds: LegacyDataset, d: UserDecision, actor: Optional[str]) -> None:
        req = next((r for r in rs.inputs if r.input_id == d.input_id), None)
        if not req:
            raise DecisionError(f"입력항목 '{d.input_id}' 없음")
        cands = build.candidates[d.input_id]
        state = build.states[d.input_id]

        if d.decision == DecisionType.LEAVE_UNMAPPED:
            if req.is_required_input:
                raise DecisionError(f"필수 입력항목 '{req.name}' 은(는) 미매핑으로 둘 수 없습니다")
            build.states[d.input_id] = InputMappingState(input_id=d.input_id, status="unmapped", decision=d, decided_at=_now())
            return

        if d.decision == DecisionType.ACCEPT_RECOMMENDATION:
            if not cands.primary:
                raise DecisionError(f"'{req.name}': 우선 추천 후보가 없습니다 — 다른 후보를 선택하거나 정보를 보완하세요")
            column = cands.primary
        else:
            if not d.column_name:
                raise DecisionError("column_name 이 필요합니다")
            column = d.column_name
            if d.decision == DecisionType.SELECT_CANDIDATE and column not in {c.column_name for c in cands.candidates}:
                raise DecisionError(f"'{column}' 은(는) Top-K 후보가 아닙니다 — select_column 을 사용하세요")

        ev = next((c for c in cands.candidates if c.column_name == column), None) or self._eval_column(req, ds, column)
        supplemented = dict(state.supplemented)
        if d.assume_target_unit and req.attr(Attr.UNIT).known:
            supplemented["unit_assumption"] = req.attr(Attr.UNIT).value

        acknowledged: list[str] = []
        if ev.tier in (Tier.EXCLUDED, Tier.SUSPECTED_MISMATCH):
            if not d.acknowledge_mismatch:
                raise DecisionError(
                    f"'{column}' 은(는) 요구조건 불일치 후보입니다({'; '.join(ev.mismatches)}). "
                    "선택하려면 acknowledge_mismatch=true 로 불일치를 확인했음을 명시하세요"
                )
            acknowledged += ev.mismatches
        acknowledged += [f"미확인: {u}" for u in ev.unknowns]

        new_state = InputMappingState(
            input_id=d.input_id,
            status="confirmed",
            column_name=column,
            decision=d.model_copy(update={"decided_by": d.decided_by or actor}),
            evaluation=ev,
            acknowledged_mismatches=acknowledged,  # 사용자 선택과 별도로 불일치 정보 유지
            supplemented=supplemented,
            decided_at=_now(),
        )
        new_state.blocking_issues = self._blocking_for(req, ev, new_state)
        build.states[d.input_id] = new_state
        # 사용자 선택 컬럼이 후보 목록에 없으면 추가하여 근거 유지
        if column not in {c.column_name for c in cands.candidates}:
            cands.candidates.append(ev)
            build.candidates[d.input_id] = self.evaluator.finalize(req, cands.candidates, cands.top_k, cands.filtered_out)

    def apply_decisions(self, build_id: str, req_body: DecisionRequest) -> ReviewResponse:
        build = self.get_build(build_id)
        if build.current_step == BuildStep.COMPLETED:
            raise DecisionError("이미 데이터셋 생성이 완료된 빌드입니다 — reuse 로 새 빌드를 만드세요")
        rs = self.get_requirements(build.requirement_set_id)
        ds = self.get_legacy(build.legacy_dataset_id)
        actor = req_body.decided_by

        # (a) 정보 보완 먼저 반영 → 전체 재판단
        supplements = [d for d in req_body.decisions if d.supplement is not None]
        for d in supplements:
            if not d.column_name:
                raise DecisionError("정보 보완에는 column_name 이 필요합니다")
            ds = self.supplement_column(ds.legacy_dataset_id, d.column_name, d.supplement, actor)
        if supplements:
            self._refresh_candidates(build, rs, ds)

        # (b) 매핑 결정
        for d in req_body.decisions:
            if d.decision == DecisionType.SUPPLEMENT:
                continue
            self._apply_one(build, rs, ds, d, actor)

        build.feasibility = self.assess_feasibility(rs, ds, build.candidates)
        build.current_step = BuildStep.CANDIDATES_READY
        build.spec_id = None  # 결정이 바뀌면 기존 명세는 더 이상 이 빌드의 현재 상태가 아님 → 재확정 필요
        build.standard = None  # 표준 데이터도 다시 만들어야 한다
        build.updated_at = _now()
        self.repo.save("builds", build.build_id, build)
        self.repo.log("build.decisions", "dataset_build", build.build_id,
                      {"decisions": [d.model_dump(mode="json", exclude_none=True) for d in req_body.decisions]}, actor)
        return self.review(build.build_id)

    def _refresh_candidates(self, build: DatasetBuild, rs: RequirementSet, ds: LegacyDataset) -> None:
        build.candidates = self._generate_candidates(rs, ds, build.top_k)
        for iid, st in build.states.items():
            if st.status != "confirmed" or not st.column_name:
                continue
            req = next(r for r in rs.inputs if r.input_id == iid)
            ev = self._eval_column(req, ds, st.column_name)
            st.evaluation = ev
            st.blocking_issues = self._blocking_for(req, ev, st)
            if ev.tier in (Tier.EXCLUDED, Tier.SUSPECTED_MISMATCH) and not (st.decision and st.decision.acknowledge_mismatch):
                st.status = "pending"
                st.blocking_issues.append(f"[{req.name}] 보완 정보 반영 결과 불일치가 확인되어 재확인 필요: {'; '.join(ev.mismatches)}")
            if st.column_name not in {c.column_name for c in build.candidates[iid].candidates}:
                build.candidates[iid].candidates.append(ev)
                build.candidates[iid] = self.evaluator.finalize(req, build.candidates[iid].candidates, build.top_k,
                                                                build.candidates[iid].filtered_out)

    def _preview(self, req: ModelInputRequirement, ds: LegacyDataset, ev: Optional[CandidateEvaluation], state: InputMappingState) -> list[PreviewRow]:
        if not ev:
            return []
        try:
            df = self.load_df(ds)
        except NotFound:
            return []
        if ev.column_name not in df.columns:
            return []
        entry = MappingEntry(
            input_id=req.input_id, input_name=req.name, order_index=req.order_index, is_required_input=req.is_required_input,
            source_column=ev.column_name, transform=self._transform_for(req, ds, ev, state),
            confirmation=ConfirmationInfo(decision_type=DecisionType.ACCEPT_RECOMMENDATION, decided_at=_now()),
        )
        try:
            rows = dataset_builder.preview_conversion(df[ev.column_name], entry, self.settings.preview_rows)
        except Exception:
            return []
        return [PreviewRow(**r) for r in rows]

    def review(self, build_id: str) -> ReviewResponse:
        build = self.get_build(build_id)
        rs = self.get_requirements(build.requirement_set_id)
        ds = self.get_legacy(build.legacy_dataset_id)
        items: list[ReviewItem] = []
        blocking: list[str] = []
        for req in rs.inputs:
            cands = build.candidates[req.input_id]
            st = build.states[req.input_id]
            ev = st.evaluation if st.status == "confirmed" else next(
                (c for c in cands.candidates if c.column_name == cands.primary), None)
            requirement = {
                k.value: {
                    "value": a.value,
                    "label": (self.dictionary.get(str(a.value)).label if a.known and self.dictionary.get(str(a.value)) else a.value),
                    "status": a.status.value,
                    "required": a.required,
                    "required_reason": a.required_reason,
                    "evidence": [e.detail for e in a.evidence],
                }
                for k, a in req.attributes.items()
            }
            if req.is_required_input and st.status != "confirmed":
                blocking.append(f"[{req.name}] 필수 입력항목 매핑 미확정 ({cands.message})")
            if st.status == "confirmed":
                blocking += st.blocking_issues
            elif st.status == "pending" and st.blocking_issues:
                blocking += st.blocking_issues
            items.append(ReviewItem(
                input_id=req.input_id,
                input_name=req.name,
                order_index=req.order_index,
                is_required_input=req.is_required_input,
                requirement=requirement,
                requirement_unknowns=[ATTR_LABEL_KO[a] for a in req.missing_attributes],
                candidates=cands,
                state=st,
                preview=self._preview(req, ds, ev, st),
            ))
        blocking = list(dict.fromkeys(blocking))
        return ReviewResponse(build_id=build_id, items=items, ready_to_confirm=not blocking, blocking_issues=blocking)

    # ===================================================================== 5. 매핑 명세
    def confirm(self, build_id: str, decided_by: Optional[str] = None) -> MappingSpec:
        review = self.review(build_id)
        if not review.ready_to_confirm:
            raise NotReady("필수 입력항목의 매핑 또는 처리 조건이 해결되지 않아 매핑 명세를 확정할 수 없습니다", review.blocking_issues)
        build = self.get_build(build_id)
        rs = self.get_requirements(build.requirement_set_id)
        ds = self.get_legacy(build.legacy_dataset_id)
        entries: list[MappingEntry] = []
        for req in rs.inputs:
            st = build.states[req.input_id]
            if st.status == "confirmed" and st.evaluation:
                ev = st.evaluation
                d = st.decision
                entries.append(MappingEntry(
                    input_id=req.input_id,
                    input_name=req.name,
                    order_index=req.order_index,
                    is_required_input=req.is_required_input,
                    target_semantic_id=req.semantic_id,
                    target_aas_path=req.aas_path,
                    source_column=st.column_name,
                    checks=ev.checks,
                    category=ev.category.value,
                    tier=ev.tier.value,
                    similarity=ev.similarity,
                    transform=self._transform_for(req, ds, ev, st),
                    confirmation=ConfirmationInfo(
                        decision_type=d.decision if d else DecisionType.ACCEPT_RECOMMENDATION,
                        decided_by=(d.decided_by if d else None) or decided_by,
                        decided_at=st.decided_at or _now(),
                        acknowledged_mismatches=st.acknowledged_mismatches,
                        supplemented_info={**st.supplemented, **self._user_supplied_info(ds, st.column_name)},
                        comment=d.comment if d else None,
                    ),
                ))
            else:  # 선택 입력 미매핑
                d = st.decision
                entries.append(MappingEntry(
                    input_id=req.input_id, input_name=req.name, order_index=req.order_index,
                    is_required_input=req.is_required_input, target_semantic_id=req.semantic_id,
                    target_aas_path=req.aas_path, source_column=None,
                    confirmation=ConfirmationInfo(
                        decision_type=DecisionType.LEAVE_UNMAPPED, decided_by=(d.decided_by if d else None) or decided_by,
                        decided_at=st.decided_at or _now(),
                    ),
                ))
        prev_version = 0
        if build.reused_from_spec_id:
            prev = self.repo.load("specs", build.reused_from_spec_id)
            prev_version = prev.version if prev else 0
        spec = MappingSpec(
            spec_id=f"spec_{uuid.uuid4().hex[:12]}",
            version=prev_version + 1,
            build_id=build.build_id,
            target=TargetInfo(
                model_name=rs.model_name, model_version=rs.model_version, aas_identifier=rs.aas_identifier,
                submodel_id=rs.submodel_id, requirement_set_id=rs.requirement_set_id, requirement_hash=rs.content_hash,
            ),
            source=SourceInfo(
                legacy_dataset_id=ds.legacy_dataset_id, name=ds.name, source_uri=ds.source_uri,
                connection_type=ds.connection_type, content_hash=ds.content_hash, schema_hash=ds.schema_hash,
            ),
            time_column=ds.time_column,
            entries=entries,
            parent_spec_id=build.reused_from_spec_id,
        )
        spec.spec_hash = self._spec_hash(spec)
        self.repo.save("specs", spec.spec_id, spec)
        build.spec_id = spec.spec_id
        build.standard = None  # 새 명세 → 표준 데이터는 다시 만든다
        build.current_step = BuildStep.MAPPING_CONFIRMED
        build.updated_at = _now()
        self.repo.save("builds", build.build_id, build)
        self.repo.log("spec.confirmed", "mapping_spec", spec.spec_id, {"build_id": build.build_id, "spec_hash": spec.spec_hash}, decided_by)
        return spec

    @staticmethod
    def _user_supplied_info(ds: LegacyDataset, column: Optional[str]) -> dict:
        col = ds.column(column) if column else None
        if not col:
            return {}
        fields = col.metadata.extra.get("_user_fields", [])
        return {f: getattr(col.metadata, f, None) for f in fields}

    @staticmethod
    def _spec_hash(spec: MappingSpec) -> str:
        payload = {
            "target": spec.target.model_dump(mode="json"),
            "source_schema": spec.source.schema_hash,
            "entries": [
                {"input": e.input_id, "order": e.order_index, "src": e.source_column,
                 "transform": e.transform.model_dump(mode="json") if e.transform else None}
                for e in sorted(spec.entries, key=lambda e: e.order_index)
            ],
            "time_column": spec.time_column,
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()

    # ===================================================================== 6. 생성·검증 (② 표준 → ③ AI-Ready)
    @staticmethod
    def _write_frame(df: pd.DataFrame, path, fmt: str) -> None:
        if fmt == "csv":
            df.to_csv(path, index=False)
        elif fmt == "parquet":
            df.to_parquet(path, index=False)
        elif fmt == "json":
            df.to_json(path, orient="records", force_ascii=False, date_format="iso")
        else:
            raise NotReady(f"지원하지 않는 출력 형식: {fmt}")

    def _discard(self, info: dict) -> None:
        """저장소에 올린 뒤 DB 기록에 실패한 단계의 파일 정리 (정리 실패는 원래 오류를 가리지 않는다)."""
        for hook in self.discard_hooks:
            try:
                hook(info)
            except Exception:
                pass

    def generate_standard(self, build_id: str, body: GenerateRequest) -> tuple[Optional[StandardData], ValidationReport]:
        """② 표준 데이터: 확정한 매핑 명세로 추출·변환 + 공통 전처리 → standard 버킷 + DB."""
        build = self.get_build(build_id)
        if not build.spec_id:
            raise NotReady("확정된 매핑 명세가 없습니다 — 먼저 confirm 하세요")
        if build.current_step == BuildStep.COMPLETED:
            raise NotReady("이미 AI-Ready 데이터셋까지 만든 빌드입니다 — reuse 로 새 빌드를 만드세요")
        spec = self.get_spec(build.spec_id)
        rs = self.get_requirements(spec.target.requirement_set_id)
        ds = self.get_legacy(spec.source.legacy_dataset_id)
        df = self._source_frame(ds, spec)
        processing = body.processing or spec.processing
        out, report, log = dataset_builder.build_dataset(spec, df, rs, processing)
        build.last_validation = report
        build.updated_at = _now()
        if not report.passed:
            build.current_step = BuildStep.VALIDATION_FAILED
            self.repo.save("builds", build.build_id, build)
            self.repo.log("dataset.validation_failed", "dataset_build", build.build_id,
                          {"issues": [i.model_dump() for i in report.issues if i.severity == "error"]})
            return None, report

        path = self.repo.output_path(f"std_{build.build_id}", "csv")
        out.to_csv(path, index=False)
        std = StandardData(
            build_id=build.build_id, spec_id=spec.spec_id, spec_hash=spec.spec_hash, format="csv",
            stored_path=str(path), content_hash=hashlib.sha256(path.read_bytes()).hexdigest(),
            record_count=int(len(out)), column_count=int(out.shape[1]), columns=[str(c) for c in out.columns],
            validation=report, processing=processing.model_dump(mode="json"), applied=log,
        )
        for hook in self.standard_hooks:
            info = hook(std, spec, rs, ds, body.catalog_key)
            if info:
                std.storage.update(info)
        self._std_cache[build.build_id] = out
        build.standard = std
        build.ai_ready_dataset_id = None
        build.current_step = BuildStep.STANDARD_READY
        try:
            self.repo.save("builds", build.build_id, build)
        except Exception:
            self._discard(std.storage)
            raise
        self.repo.log("standard.generated", "dataset_build", build.build_id,
                      {"spec_id": spec.spec_id, "rows": std.record_count, "hash": std.content_hash,
                       "uri": std.storage.get("data_uri")})
        return std, report

    def generate_ai_ready(self, build_id: str, body: GenerateRequest) -> AIReadyDataset:
        """③ AI-Ready 데이터셋: 표준 데이터 + 특화 전처리 → ai-ready 버킷(데이터 + AAS 카탈로그) + DB."""
        build = self.get_build(build_id)
        std = build.standard
        if build.current_step != BuildStep.STANDARD_READY or std is None:
            raise NotReady("표준 데이터가 없습니다 — 먼저 표준 데이터를 생성하세요 (POST /builds/{id}/standard)")
        spec = self.get_spec(std.spec_id)
        rs = self.get_requirements(spec.target.requirement_set_id)
        ds = self.get_legacy(spec.source.legacy_dataset_id)
        std_df = self._std_cache.pop(build.build_id, None)
        if std_df is None:
            std_df = pd.read_csv(std.stored_path)
        fmt = body.output_format.lower()
        did = f"ard_{uuid.uuid4().hex[:12]}"
        path = self.repo.output_path(did, fmt)
        # 공통 · 특화 전처리(전처리 에이전트). 결과 파일은 AI-Ready 출력 폴더의 preprocessing/ 에 받아 두고 catalog.publish 가 올린다.
        # 결측 정책은 DB model_version.preprocessing 에서 읽는다 (DB 가 없는 환경이면 에이전트 기본값 decide).
        recorder = getattr(self.repo, "recorder", None)
        missing_policy = specialized.missing_policy_from_db(recorder.model_preprocessing(rs)) if recorder else None
        out, specialized_log = specialized.apply(
            std_df, spec, rs,
            aas_env_path=self.repo.root / "requirements_env" / f"{rs.requirement_set_id}.json",
            task=body.task, work_dir=path.parent / "preprocessing", missing_policy=missing_policy)
        self._write_frame(out, path, fmt)
        content_hash = hashlib.sha256(path.read_bytes()).hexdigest()
        version = str(1 + sum(1 for d in self.repo.list("datasets") if d.spec_id == spec.spec_id))
        dataset = AIReadyDataset(
            ai_ready_dataset_id=did,
            build_id=build.build_id,
            spec_id=spec.spec_id,
            spec_hash=spec.spec_hash,
            name=body.name or f"{ds.name}-ai-ready",
            format=fmt,
            version=version,
            stored_path=str(path),
            content_hash=content_hash,
            record_count=int(len(out)),
            column_count=int(out.shape[1]),
            columns=[str(c) for c in out.columns],
            validation=std.validation,
            lineage={
                "requirement_set_id": rs.requirement_set_id,
                "requirement_hash": rs.content_hash,
                "model": {"name": rs.model_name, "version": rs.model_version, "aas": rs.aas_identifier, "submodel": rs.submodel_id},
                "legacy_dataset_id": ds.legacy_dataset_id,
                "source_content_hash": ds.content_hash,
                "source_schema_hash": ds.schema_hash,
                "source_ref": ds.source_ref,
                "spec_id": spec.spec_id,
                "spec_version": spec.version,
                "processing": std.processing,
                "catalog_key": body.catalog_key,
                "applied": std.applied,
                "standard": {"uri": std.storage.get("data_uri"), "content_hash": std.content_hash,
                             "record_count": std.record_count},
                "specialized": specialized_log,
            },
        )
        for hook in self.post_generate_hooks:
            info = hook(dataset, spec, rs, ds)
            if info:
                dataset.catalog.update(info)
        build.ai_ready_dataset_id = did
        build.current_step = BuildStep.COMPLETED
        build.completed_at = _now()
        build.updated_at = _now()
        try:
            self.repo.save("datasets", did, dataset)
            self.repo.save("builds", build.build_id, build)
        except Exception:
            self._discard(dataset.catalog)
            raise
        self.repo.log("dataset.generated", "ai_ready_dataset", did,
                      {"build_id": build.build_id, "spec_id": spec.spec_id, "rows": dataset.record_count, "hash": content_hash})
        return dataset

    def generate(self, build_id: str, body: GenerateRequest) -> tuple[Optional[AIReadyDataset], ValidationReport]:
        """② 표준 → ③ AI-Ready 를 차례로 (기존 화면 호환: 한 번 부르면 AI-Ready 까지)."""
        std, report = self.generate_standard(build_id, body)
        if std is None:
            return None, report
        return self.generate_ai_ready(build_id, body), report

    # ===================================================================== 7. 재사용·변경 영향
    def reuse_spec(self, spec_id: str, legacy_dataset_id: str, requirement_set_id: Optional[str] = None) -> dict:
        """기존 매핑 명세를 새 데이터(또는 갱신된 요구조건)에 재사용.
        변경되지 않은 항목은 확정 상태를 승계하고, 영향받는 항목만 재검토(pending)로 둔다."""
        spec = self.get_spec(spec_id)
        rs = self.get_requirements(requirement_set_id or spec.target.requirement_set_id)
        ds = self.get_legacy(legacy_dataset_id)
        old_rs = self.repo.load("requirements", spec.target.requirement_set_id)
        old_ds = self.repo.load("legacy", spec.source.legacy_dataset_id)

        build = self.create_build(rs.requirement_set_id, ds.legacy_dataset_id)
        build.reused_from_spec_id = spec.spec_id
        old_entries = {e.input_name: e for e in spec.entries}
        impact: list[dict] = []
        for req in rs.inputs:
            e = old_entries.get(req.name)
            reasons: list[str] = []
            if e is None:
                reasons.append("신규 입력항목 (기존 명세에 없음)")
            else:
                old_req = next((r for r in (old_rs.inputs if old_rs else []) if r.name == req.name), None)
                if old_req and requirement_hash([old_req]) != requirement_hash([req]):
                    reasons.append("모델 입력 요구조건 변경")
                if e.source_column:
                    new_col = ds.column(e.source_column)
                    old_col = old_ds.column(e.source_column) if old_ds else None
                    if not new_col:
                        reasons.append(f"원천 컬럼 '{e.source_column}' 이(가) 새 데이터에 없음")
                    elif old_col:
                        if new_col.profile.inferred_dtype != old_col.profile.inferred_dtype:
                            reasons.append(f"원천 컬럼 자료형 변경 {old_col.profile.inferred_dtype}→{new_col.profile.inferred_dtype}")
                        if new_col.attr(Attr.UNIT).value != old_col.attr(Attr.UNIT).value:
                            reasons.append(f"원천 컬럼 단위 변경 {old_col.attr(Attr.UNIT).value}→{new_col.attr(Attr.UNIT).value}")
            if e is not None and not reasons:
                st = build.states[req.input_id]
                if e.source_column:
                    ev = self._eval_column(req, ds, e.source_column)
                    st.status, st.column_name, st.evaluation = "confirmed", e.source_column, ev
                    st.acknowledged_mismatches = e.confirmation.acknowledged_mismatches
                    st.supplemented = {k: v for k, v in e.confirmation.supplemented_info.items() if k == "unit_assumption"}
                    st.decision = UserDecision(input_id=req.input_id, decision=e.confirmation.decision_type,
                                               column_name=e.source_column,
                                               acknowledge_mismatch=bool(e.confirmation.acknowledged_mismatches),
                                               comment=f"reused from {spec.spec_id}")
                    st.decided_at = _now()
                    st.blocking_issues = self._blocking_for(req, ev, st)
                    if ev.tier == Tier.EXCLUDED and not e.confirmation.acknowledged_mismatches:
                        st.status = "pending"
                        reasons.append("재평가 결과 확인된 불일치")
                else:
                    st.status = "unmapped"
            impact.append({"input_id": req.input_id, "input_name": req.name,
                           "reused": not reasons, "reasons": reasons,
                           "source_column": e.source_column if e else None})
        self.repo.save("builds", build.build_id, build)
        self.repo.log("spec.reused", "dataset_build", build.build_id, {"spec_id": spec.spec_id, "impact": impact})
        return {"build_id": build.build_id, "reused_from_spec_id": spec.spec_id, "impact": impact,
                "needs_review": [i for i in impact if not i["reused"]]}

    def suggest_specs(self, requirement_set_id: str, legacy_dataset_id: str, limit: int = 5) -> list[dict]:
        """같은 모델(요구조건 해시 또는 모델 AAS·이름)로 확정했던 명세 중, 새 데이터에 매핑 컬럼이 남아 있는 것을 추천.
        요구조건 세트 ID 는 파싱할 때마다 새로 발급되므로 ID 가 아니라 내용 해시로 같은 모델을 판단한다."""
        rs = self.get_requirements(requirement_set_id)
        ds = self.get_legacy(legacy_dataset_id)
        specs = [sp for sp in self.repo.list("specs") if sp.status == "confirmed"]
        parents = {sp.parent_spec_id for sp in specs if sp.parent_spec_id}
        datasets = self.repo.list("datasets")
        out = []
        for sp in specs:
            if sp.spec_id in parents:          # 더 새 버전으로 대체된 명세는 숨김
                continue
            same_req = bool(rs.content_hash) and sp.target.requirement_hash == rs.content_hash
            same_model = bool(rs.model_name) and sp.target.model_name == rs.model_name and \
                sp.target.aas_identifier == rs.aas_identifier
            if not (same_req or same_model):
                continue
            mapped = [e.source_column for e in sp.entries if e.source_column]
            present = [c for c in mapped if ds.column(c)]
            if not mapped or not present:
                continue
            decided_by = next((e.confirmation.decided_by for e in sp.entries if e.confirmation.decided_by), None)
            out.append({
                "spec_id": sp.spec_id,
                "version": sp.version,
                "created_at": sp.created_at,
                "decided_by": decided_by,
                "model_name": sp.target.model_name,
                "source_name": sp.source.name,
                "source_uri": sp.source.source_uri,
                "same_requirements": same_req,
                "same_schema": sp.source.schema_hash == ds.schema_hash,
                "mapped_count": len(mapped),
                "present_count": len(present),
                "missing_columns": [c for c in mapped if c not in present],
                "coverage": round(len(present) / len(mapped), 3),
                "generated_datasets": sum(1 for d in datasets if d.spec_id == sp.spec_id),
                "entries": [{"input_name": e.input_name, "source_column": e.source_column} for e in sp.entries],
            })
        out.sort(key=lambda x: (x["same_requirements"], x["same_schema"], x["coverage"], x["created_at"]), reverse=True)
        return out[:limit]

    def find_reusable_specs(self, requirement_set_id: str, legacy_dataset_id: str) -> list[MappingSpec]:
        ds = self.get_legacy(legacy_dataset_id)
        return self.repo.find_specs(requirement_set_id, ds.schema_hash)
