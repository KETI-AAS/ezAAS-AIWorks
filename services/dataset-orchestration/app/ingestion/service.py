"""수집 서비스: 데이터 소스(커넥터 인스턴스) 등록 → 연결 테스트 → 스키마 탐색 → 레거시 데이터셋 등록,
그리고 AI-Ready 생성 시 매핑 명세의 컬럼만 원천에서 추출.

원천 보존(특허)의 해석: 원천 전체의 기준 원본은 원천 위치(버킷/폴더)에 그대로 둔다.
서비스는 등록 시점의 파일 구성(manifest: 경로·크기)과 그 해시를 보존하고, 생성 시 원천이 바뀌었는지 확인한다.
"""
from __future__ import annotations

import hashlib
import json
import threading
import uuid
from pathlib import Path
from typing import Optional

import pandas as pd

from app.catalog import CatalogService
from app.common.errors import NotFound, NotReady, SourceAccessError
from app.mapping.schemas.legacy import ColumnMetadataInput, LegacyDataset
from app.mapping.services.pipeline import MappingService
from app.storage_layout import object_store_from

from .config import IngestionSettings
from .uploads import UploadService
from .connectors import build_connector, connector_types
from .connectors.base import Connector
from .schemas import (
    AnnotationInfo,
    ConnectionTestResult,
    ConnectorTypeInfo,
    CreateSourceRequest,
    DataSource,
    RegisterGroupRequest,
    SchemaGroup,
    SourceFile,
)
from app.mapping.schemas.common import utcnow


def manifest_hash(files: list[SourceFile]) -> str:
    payload = [[f.path, f.size] for f in sorted(files, key=lambda f: f.path)]
    return hashlib.sha256(json.dumps(payload).encode()).hexdigest()


class IngestionService:
    def __init__(self, settings: IngestionSettings, mapping: MappingService, root: Path):
        self.settings = settings
        self.mapping = mapping
        self.root = Path(root) / "ingestion"
        for d in ("sources", "manifests", "extracts"):
            (self.root / d).mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        mapping.register_source_loader("csv", self.load_columns_for_generate)
        # 사용자 업로드: 객체 저장소(S3 설정 시) 또는 서버 로컬 폴더에 표준화해 저장 → 같은 CSV 커넥터로 읽는다
        # 서비스 저장소 (버킷 체계: app/storage_layout.py). S3 미설정 시 {data_dir}/store/{bucket}/ 로컬 폴더
        self.store = object_store_from(settings, root)
        self.uploads = UploadService(settings, root, self.store)
        # AI Works 테이블 기록 (AIWORKS_DATABASE_URL 설정 시): 업로드 원본·레거시·AI-Ready 파일의 버킷/키를 같은 저장소 기준으로
        if hasattr(mapping.repo, "attach_store"):
            if not self.store.is_s3 and not mapping.repo.recorder.settings.allow_local_store:
                raise RuntimeError("AI Works 테이블 기록(AIWORKS_DATABASE_URL)에는 RustFS 설정(AIWORKS_S3_ENDPOINT)이 필요합니다 — "
                                   "DB 에 남기는 파일 경로를 다른 서비스가 RustFS 에서 읽기 때문입니다")
            mapping.repo.attach_store(self.store)
            self.uploads.recorder = mapping.repo.recorder
        # AAS 카탈로그: AI-Ready 생성 시 ai-ready/{model}/{dataset_id}/ 에 data·aas.json·mapping-spec.json 적재
        self.catalog = CatalogService(self.store)
        # 단계별 적재: ② 표준 데이터 → standard 버킷, ③ AI-Ready → ai-ready 버킷(+ AAS). DB 기록 실패 시 정리
        for attr, fn in (("post_generate_hooks", self.catalog.publish), ("standard_hooks", self.catalog.publish_standard),
                         ("discard_hooks", self.catalog.discard)):
            hooks = [h for h in getattr(mapping, attr) if not isinstance(getattr(h, "__self__", None), CatalogService)]
            setattr(mapping, attr, [*hooks, fn])
        mapping.store = self.store
        if not self.store.is_s3:
            local = self.store.local_root.resolve()
            local.mkdir(parents=True, exist_ok=True)
            if str(local) not in settings.local_roots:
                settings.local_roots = [*settings.local_roots, str(local)]

    # ------------------------------------------------------------------ 저장
    def _path(self, source_id: str) -> Path:
        safe = "".join(ch for ch in source_id if ch.isalnum() or ch in "-_")
        return self.root / "sources" / f"{safe}.json"

    def _save(self, src: DataSource) -> DataSource:
        with self._lock:
            self._path(src.source_id).write_text(src.model_dump_json(indent=2), encoding="utf-8")
        return src

    def get(self, source_id: str) -> DataSource:
        p = self._path(source_id)
        if not p.exists():
            raise NotFound(f"data source {source_id}")
        return DataSource.model_validate_json(p.read_text(encoding="utf-8"))

    def list(self) -> list[DataSource]:
        return [DataSource.model_validate_json(p.read_text(encoding="utf-8"))
                for p in sorted((self.root / "sources").glob("*.json"))]

    def _connector(self, src: DataSource) -> Connector:
        return build_connector(src.connector_type.value, src.config, self.settings)

    def _group(self, src: DataSource, group_id: str) -> SchemaGroup:
        g = src.group(group_id)
        if not g:
            raise NotFound(f"schema group {group_id} (먼저 discover 를 실행하세요)")
        return g

    # ------------------------------------------------------------------ 소스
    @staticmethod
    def types() -> list[ConnectorTypeInfo]:
        return connector_types()

    def create(self, req: CreateSourceRequest) -> DataSource:
        conn = build_connector(req.connector_type.value, req.config, self.settings)
        conn.validate()  # 허용 경로·형식 검증 (실패 시 SourceAccessError → 422)
        src = DataSource(
            source_id=f"src_{uuid.uuid4().hex[:12]}", name=req.name, connector_type=req.connector_type,
            config=conn.config.model_dump(mode="json"),
        )
        self.mapping.repo.log("ingestion.source_created", "data_source", src.source_id,
                              {"type": src.connector_type.value, "location": src.config.get("location")})
        return self._save(src)

    def test(self, source_id: str) -> ConnectionTestResult:
        src = self.get(source_id)
        result = self._connector(src).test()
        src.last_test = result
        if src.status != "discovered" or not result.ok:
            src.status = "connected" if result.ok else "failed"
        self._save(src)
        return result

    def discover(self, source_id: str) -> DataSource:
        src = self.get(source_id)
        try:
            groups = self._connector(src).discover()
        except SourceAccessError:
            src.status = "failed"
            self._save(src)
            raise
        prev = {g.group_id: g.legacy_dataset_id for g in src.groups}
        for g in groups:
            g.legacy_dataset_id = prev.get(g.group_id)
        src.groups, src.status, src.discovered_at = groups, "discovered", utcnow()
        self.mapping.repo.log("ingestion.discovered", "data_source", source_id,
                              {"groups": [{"id": g.group_id, "files": g.file_count, "columns": len(g.columns)} for g in groups]})
        return self._save(src)

    def preview(self, source_id: str, group_id: str, limit: int = 20) -> list[dict]:
        src = self.get(source_id)
        df = self._connector(src).sample(self._group(src, group_id), min(max(limit, 1), 500))
        return json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))

    def annotation(self, source_id: str, group_id: str) -> Optional[AnnotationInfo]:
        src = self.get(source_id)
        g = self._group(src, group_id)
        return self._connector(src).read_annotation([c.name for c in g.columns])

    # ------------------------------------------------------------------ 레거시 데이터셋 등록
    def register_group(self, source_id: str, group_id: str, req: RegisterGroupRequest) -> LegacyDataset:
        src = self.get(source_id)
        g = self._group(src, group_id)
        conn = self._connector(src)
        n = req.sample_rows or self.settings.sample_rows
        df = conn.sample(g, n)

        meta: dict[str, ColumnMetadataInput] = {}
        annotation: Optional[AnnotationInfo] = None
        if req.use_annotation:
            annotation = conn.read_annotation([c.name for c in g.columns])
            if annotation:
                meta.update(annotation.columns)
        if req.metadata:
            from app.mapping.core.legacy_analyzer import parse_column_metadata

            meta.update(parse_column_metadata(req.metadata))

        total_rows: Optional[int] = None
        row_count_exact = False
        if req.count_rows:
            if g.file_count > self.settings.exact_count_file_limit:
                total_rows = conn.estimate_rows(g)   # 파일이 많으면 표본으로 추정 — 정확한 값은 생성 시 확정
            else:
                total_rows, row_count_exact = conn.count_rows(g), True
        mhash = manifest_hash(g.files)
        (self.root / "manifests" / f"{mhash}.json").write_text(
            json.dumps([f.model_dump() for f in g.files], ensure_ascii=False), encoding="utf-8")
        location = src.config.get("location")
        source_ref = {
            "source_id": src.source_id,
            "group_id": g.group_id,
            "connector_type": src.connector_type.value,
            "location": location,
            "pattern": src.config.get("pattern"),
            "file_count": g.file_count,
            "total_bytes": g.total_bytes,
            "manifest_hash": mhash,
            "profile_basis": f"sample {len(df)} rows from {min(self.settings.sample_files, g.file_count)} files",
            "row_count_exact": row_count_exact,
            "schema_basis": g.schema_basis,
            "schema_checked_files": g.checked_file_count,
            "annotation": annotation.model_dump(exclude={"columns"}) if annotation else None,
            "type_conflicts": g.type_conflicts,
        }
        ds = self.mapping.register_legacy_frame(
            df, name=req.name or f"{src.name}:{g.group_id}", metadata=meta,
            connection_type=src.connector_type.value, source_uri=location, content_hash=mhash,
            record_count=total_rows if total_rows is not None else len(df), source_ref=source_ref,
        )
        g.legacy_dataset_id = ds.legacy_dataset_id
        self._save(src)
        return ds

    # ------------------------------------------------------------------ 생성 시 원천 추출 (pipeline 이 호출)
    def load_columns_for_generate(self, ds: LegacyDataset, columns: list[str]) -> pd.DataFrame:
        ref = ds.source_ref or {}
        src = self.get(ref.get("source_id", ""))
        g = self._group(src, ref.get("group_id", ""))
        conn = self._connector(src)
        current = conn.current_files(g)
        if manifest_hash(current) != ref.get("manifest_hash"):
            raise NotReady(
                "레거시 데이터 등록 이후 원천 파일 구성(크기)이 바뀌었습니다 — 같은 원천으로 재현할 수 없으므로 "
                "discover/register 를 다시 실행하고 기존 명세를 재사용(reuse)하세요",
                [f"manifest {ref.get('manifest_hash', '')[:12]} → {manifest_hash(current)[:12]}"],
            )
        key = hashlib.sha1(json.dumps([ref.get("manifest_hash"), columns]).encode()).hexdigest()[:16]
        out = self.root / "extracts" / f"{ds.legacy_dataset_id}_{key}.parquet"
        if not out.exists():
            rows = conn.extract(g, columns, out)
            self.mapping.repo.log("ingestion.extracted", "legacy_dataset", ds.legacy_dataset_id,
                                  {"columns": columns, "rows": rows, "files": g.file_count, "path": str(out)})
        return pd.read_parquet(out)
