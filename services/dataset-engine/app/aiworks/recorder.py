"""매핑 흐름의 단계별 결과를 AI Works 테이블에 기록한다.

    ① 업로드        → storage_object (legacy 버킷의 원본·변환 사본 파일마다 1행)
       레거시 등록   → legacy_dataset (+ 원본 storage_object 연결)
       빌드·매핑·확정 → dataset_build (mapping_result: 후보·결정·명세·기준 데이터셋)
    ② 표준 데이터    → storage_object(standard 파일) → dataset_build.standard_storage_object_id, preprocessing_result
       생성 실패     → dataset_build (current_step=validation_failed, preprocessing_result.validation)
    ③ AI-Ready      → storage_object(ai-ready 파일 · aas.json · 전처리 결과 파일) → ai_ready_dataset(+ aas_storage_object_id),
                       dataset_build 의 공통 · 특화 전처리(preprocessing_result.specialized) · 미리보기 결과
    모든 이벤트      → audit_log

서비스 내부 id(lds_…, bld_…, ard_…)는 JSON 컬럼에 함께 남겨 같은 행을 다시 찾는다
(legacy_dataset.connection_config.service_id, dataset_build.mapping_result.build_id,
 dataset_build.preview_result.ai_ready_dataset_id).

DB 기록에 실패하면 예외를 그대로 올린다 — DB 가 설정된 환경에서 '화면에서는 성공, DB 에는 없음' 상태를 만들지 않기 위해서다.
"""
from __future__ import annotations

import json
import mimetypes
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Optional

from pydantic import BaseModel

from app.common.errors import NotReady

from .config import AiWorksSettings, current_user_email


class AiWorksError(NotReady):
    """AI Works 테이블에 기록할 수 없는 상태 (시드 누락, 모델 미등록 등) — 화면에는 409 와 사유로 보인다."""


def _json(obj: Any) -> Any:
    if isinstance(obj, BaseModel):
        return obj.model_dump(mode="json")
    return json.loads(json.dumps(obj, default=str, ensure_ascii=False))


# audit_log.target_table: 서비스의 대상 이름 → 행이 있는 테이블
_TARGET_TABLE = {
    "legacy_dataset": "legacy_dataset",
    "dataset_build": "dataset_build",
    "mapping_spec": "dataset_build",      # 명세는 dataset_build.mapping_result.spec 에 저장
    "ai_ready_dataset": "ai_ready_dataset",
    "requirement_set": "model_version",
    "data_source": "data_source",         # 서비스 내부 개념 (테이블 없음)
    "upload": "storage_object",
}


class AiWorksRecorder:
    def __init__(self, settings: AiWorksSettings, store: Any = None):
        if not settings.enabled:
            raise AiWorksError("AIWORKS_DATABASE_URL 이 설정되지 않았습니다")
        self.settings = settings
        self.store = store  # app.storage_layout.ObjectStore (ingestion 이 연결)
        self._user_id: Optional[int] = None

    # ------------------------------------------------------------------ 연결
    @contextmanager
    def tx(self) -> Iterator[Any]:
        import psycopg
        from psycopg import sql

        with psycopg.connect(self.settings.database_url) as conn:  # 블록이 끝나면 commit, 예외면 rollback
            with conn.cursor() as cur:
                cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(self.settings.schema)))
                yield cur

    @staticmethod
    def _jsonb(obj: Any) -> Any:
        from psycopg.types.json import Jsonb

        return None if obj is None else Jsonb(_json(obj))

    def user_id(self, cur) -> int:
        if self._user_id is None:
            email = current_user_email(self.settings)
            cur.execute("SELECT app_user_id FROM app_user WHERE email = %s", (email,))
            row = cur.fetchone()
            if not row:
                raise AiWorksError(f"현재 사용자({email})가 app_user 에 없습니다 — scripts/seed_aiworks.py 를 먼저 실행하세요")
            self._user_id = int(row[0])
        return self._user_id

    # ------------------------------------------------------------------ storage_object
    def upsert_storage_object(self, cur, *, bucket: str, key: str, file_name: str, size: int,
                              content_hash: Optional[str], object_type: str, content_type: Optional[str] = None) -> int:
        cur.execute(
            """
            INSERT INTO storage_object (bucket_name, object_key, file_name, object_type, size_bytes, content_hash,
                                        content_type, created_at, created_by_app_user_id)
            VALUES (%s, %s, %s, %s, %s, %s, %s, now(), %s)
            ON CONFLICT (bucket_name, object_key) DO UPDATE
               SET file_name = EXCLUDED.file_name, size_bytes = EXCLUDED.size_bytes,
                   content_hash = COALESCE(EXCLUDED.content_hash, storage_object.content_hash),
                   object_type = COALESCE(EXCLUDED.object_type, storage_object.object_type),
                   content_type = COALESCE(EXCLUDED.content_type, storage_object.content_type)
            RETURNING storage_object_id
            """,
            (bucket, key, file_name, object_type, int(size or 0), content_hash,
             content_type or mimetypes.guess_type(file_name)[0], self.user_id(cur)),
        )
        return int(cur.fetchone()[0])

    def _location(self, uri: str) -> tuple[str, str]:
        """저장 위치 URI → (bucket, key). 서비스 저장소 밖이면 ('external', uri)."""
        sp = self.store.split(uri) if self.store else None
        if sp and sp[1]:
            return sp
        if uri.startswith("s3://"):
            bucket, _, key = uri[5:].partition("/")
            return bucket, key or "/"
        return "external", uri

    # ------------------------------------------------------------------ 1. 업로드
    def record_upload(self, upload_id: str, bucket: str, files: list[dict], annotation: Optional[dict] = None,
                      converted: Optional[list[dict]] = None) -> list[int]:
        """files: [{key, name, size, sha256, content_type}] — legacy 버킷의 원본(original/) 파일.
        converted: 같은 꼴의 UTF-8 CSV 사본(converted/) 파일."""
        ids: list[int] = []
        with self.tx() as cur:
            for f in files:
                ids.append(self.upsert_storage_object(
                    cur, bucket=bucket, key=f["key"], file_name=f["name"], size=f["size"],
                    content_hash=f.get("sha256"), object_type="legacy_raw", content_type=f.get("content_type")))
            for f in converted or []:
                ids.append(self.upsert_storage_object(
                    cur, bucket=bucket, key=f["key"], file_name=f["name"], size=f["size"],
                    content_hash=f.get("sha256"), object_type="legacy_converted", content_type=f.get("content_type")))
            if annotation:
                ids.append(self.upsert_storage_object(
                    cur, bucket=bucket, key=annotation["key"], file_name=annotation["name"], size=annotation["size"],
                    content_hash=annotation.get("sha256"), object_type="legacy_annotation"))
            self._audit(cur, "upload.stored", "upload", upload_id, ids[0] if ids else None,
                        {"bucket": bucket, "files": [f["key"] for f in files],
                         "converted": [f["key"] for f in converted or []],
                         "annotation": annotation["key"] if annotation else None, "storage_object_ids": ids})
        return ids

    # ------------------------------------------------------------------ 2. 레거시 등록
    def _legacy_id(self, cur, service_id: str) -> Optional[int]:
        cur.execute("SELECT legacy_dataset_id FROM legacy_dataset WHERE connection_config->>'service_id' = %s "
                    "ORDER BY legacy_dataset_id DESC LIMIT 1", (service_id,))
        row = cur.fetchone()
        return int(row[0]) if row else None

    def _legacy_storage(self, cur, ds: Any) -> tuple[int, list[str]]:
        """레거시 원본 파일의 storage_object. 업로드 원천(legacy/{upload_id}/...)이면 original/ 의 원본 파일,
        아니면 원천 위치 자체."""
        loc = (ds.source_ref or {}).get("location") or ds.source_uri or ds.stored_path or ""
        upload_id = self.store.upload_id_of(loc) if self.store else None
        if upload_id:
            from app.storage_layout import original_key

            cur.execute(
                "SELECT storage_object_id, object_key FROM storage_object "
                "WHERE bucket_name = %s AND object_key LIKE %s AND object_type = 'legacy_raw' AND purged_at IS NULL "
                "ORDER BY storage_object_id",
                (self.store.buckets.legacy, original_key(upload_id) + "%"),
            )
            rows = cur.fetchall()
            if rows:
                return int(rows[0][0]), [r[1] for r in rows]
        bucket, key = self._location(loc)
        ref = ds.source_ref or {}
        name = ref.get("pattern") or Path(key.rstrip("/")).name or key
        so = self.upsert_storage_object(cur, bucket=bucket, key=key, file_name=name, size=ref.get("total_bytes") or 0,
                                        content_hash=None, object_type="legacy_source")
        return so, [key]

    def on_legacy(self, ds: Any) -> int:
        with self.tx() as cur:
            uid = self.user_id(cur)
            so_id, keys = self._legacy_storage(cur, ds)
            config = {
                "service_id": ds.legacy_dataset_id,
                "file_format": ds.file_format,
                "schema_hash": ds.schema_hash,
                "content_hash": ds.content_hash,
                "time_column": ds.time_column,
                "storage_keys": keys,
                "source_ref": ds.source_ref,
            }
            values = (uid, so_id, ds.name, ds.connection_type, self._jsonb(config), "registered", ds.source_uri,
                      ds.record_count, ds.column_count, self._jsonb([c.model_dump(mode="json") for c in ds.columns]),
                      "registered")
            lid = self._legacy_id(cur, ds.legacy_dataset_id)
            if lid is None:
                cur.execute(
                    """
                    INSERT INTO legacy_dataset (app_user_id, storage_object_id, name, connection_type, connection_config,
                                                connection_status, source_uri, record_count, column_count, column_schema,
                                                status, created_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now())
                    RETURNING legacy_dataset_id
                    """, values)
                lid = int(cur.fetchone()[0])
            else:
                cur.execute(
                    """
                    UPDATE legacy_dataset SET app_user_id = %s, storage_object_id = %s, name = %s, connection_type = %s,
                           connection_config = %s, connection_status = %s, source_uri = %s, record_count = %s,
                           column_count = %s, column_schema = %s, status = %s
                     WHERE legacy_dataset_id = %s
                    """, (*values, lid))
            return lid

    # ------------------------------------------------------------------ 3. 빌드 (모델 선택·매핑·확정)
    def _build_id(self, cur, service_id: str) -> Optional[int]:
        cur.execute("SELECT dataset_build_id FROM dataset_build WHERE mapping_result->>'build_id' = %s "
                    "ORDER BY dataset_build_id DESC LIMIT 1", (service_id,))
        row = cur.fetchone()
        return int(row[0]) if row else None

    def _model(self, cur, rs: Any) -> tuple[int, int]:
        """요구조건(모델 AAS) → (ai_model_id, ai_model_version_id). 제품 AAS id(product_aas_identifier) 또는 셸 id(aas_instance) 로 찾는다."""
        ids = [i for i in (getattr(rs, "aas_identifier", None), getattr(rs, "submodel_id", None)) if i]
        if ids:
            cur.execute(
                """
                SELECT m.ai_model_id,
                       COALESCE(m.current_model_version_id,
                                (SELECT max(v.ai_model_version_id) FROM model_version v WHERE v.ai_model_id = m.ai_model_id))
                  FROM ai_model m
                 WHERE m.product_aas_identifier = ANY(%s) AND m.deleted_at IS NULL
                 ORDER BY m.ai_model_id DESC LIMIT 1
                """, (ids,))
            row = cur.fetchone()
            if row and row[1] is not None:
                return int(row[0]), int(row[1])
            # 모델 등록(RegistryEngine)은 ai_model.product_aas_identifier 에 제품 URI(URIOfTheProduct)를 쓰고,
            # 셸 id 는 aas_instance.aas_identifier 에 둔다. 요구조건이 셸 id 를 들고 오면 그 길로 찾는다.
            cur.execute(
                """
                SELECT m.ai_model_id,
                       COALESCE(m.current_model_version_id,
                                (SELECT max(v.ai_model_version_id) FROM model_version v WHERE v.ai_model_id = m.ai_model_id))
                  FROM aas_instance i
                  JOIN aas_composition c ON c.aas_composition_id = i.aas_composition_id
                  JOIN ai_model m ON m.ai_model_id = c.ai_model_id
                 WHERE i.aas_identifier = ANY(%s) AND m.deleted_at IS NULL
                 ORDER BY i.aas_instance_id DESC LIMIT 1
                """, (ids,))
            row = cur.fetchone()
            if row and row[1] is not None:
                return int(row[0]), int(row[1])
        label = getattr(rs, "model_name", None) or getattr(rs, "aas_identifier", None) or "?"
        raise AiWorksError(f"선택한 모델({label})이 AI Works 테이블(ai_model·model_version)에 등록되어 있지 않아 "
                           "빌드를 저장할 수 없습니다")

    def model_preprocessing(self, rs: Any) -> Optional[str]:
        """요구조건(모델 AAS)의 model_version.preprocessing(전처리 파일 내용) — 5단계 결측 정책의 출처."""
        with self.tx() as cur:
            _, version_id = self._model(cur, rs)
            cur.execute("SELECT preprocessing FROM model_version WHERE ai_model_version_id = %s", (version_id,))
            row = cur.fetchone()
        return row[0] if row else None

    def train_target(self, rs: Any) -> Optional[str]:
        """요구조건(모델 AAS)의 학습 계약이 정한 정답 열 이름. 모델이 미등록이거나 계약이 아직 없으면 None.

        계약은 AI 엔진이 판정하고 RegistryEngine 이 짝 데이터셋의 현재 판 metadata.aiworks_train_contract 에
        판 번호를 열쇠로 적어 둔 것이다. 여기서는 읽기만 한다."""
        with self.tx() as cur:
            try:
                model_id, version_id = self._model(cur, rs)
            except AiWorksError:
                return None  # 미등록 모델도 요구조건은 읽을 수 있다 — 저장(빌드) 때 사유와 함께 막힌다
            cur.execute(
                """
                SELECT v.metadata -> 'aiworks_train_contract' -> %s::text -> 'target' ->> 'name'
                  FROM (SELECT c.ai_dataset_id FROM aas_composition c WHERE c.ai_model_id = %s
                         ORDER BY c.aas_composition_id DESC LIMIT 1) pair
                  JOIN ai_dataset d ON d.ai_dataset_id = pair.ai_dataset_id AND d.deleted_at IS NULL
                  JOIN dataset_version v ON v.aid_version_id = d.current_dataset_version_id
                """, (str(version_id), model_id))
            row = cur.fetchone()
        return row[0] if row else None

    def _reference_dataset(self, cur, ai_model_id: int) -> Optional[dict]:
        """모델 쌍(aas_composition)의 기준 데이터셋 — 매핑·값 범위 비교의 기준 (표준 데이터 파일)."""
        cur.execute(
            """
            SELECT d.ai_dataset_id, d.name, v.aid_version_id, v.version, so.storage_object_id, so.bucket_name, so.object_key
              FROM aas_composition c
              JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id AND d.deleted_at IS NULL
              LEFT JOIN dataset_version v ON v.aid_version_id = d.current_dataset_version_id
              LEFT JOIN storage_object so ON so.storage_object_id = v.storage_object_id
             WHERE c.ai_model_id = %s
             ORDER BY c.aas_composition_id DESC LIMIT 1
            """, (ai_model_id,))
        r = cur.fetchone()
        if not r:
            return None
        return {"ai_dataset_id": r[0], "name": r[1], "aid_version_id": r[2], "version": r[3],
                "storage_object_id": r[4], "bucket": r[5], "object_key": r[6]}

    def on_build(self, build: Any, rs: Any, spec: Any = None) -> int:
        with self.tx() as cur:
            lid = self._legacy_id(cur, build.legacy_dataset_id)
            if lid is None:
                raise AiWorksError(f"레거시 데이터셋 {build.legacy_dataset_id} 이 legacy_dataset 에 없습니다")
            model_id, version_id = self._model(cur, rs)
            mapping = {
                "build_id": build.build_id,
                "requirement_set_id": build.requirement_set_id,
                "model": {"name": rs.model_name, "version": rs.model_version, "aas_identifier": rs.aas_identifier,
                          "ai_model_id": model_id, "ai_model_version_id": version_id},
                "reference_dataset": self._reference_dataset(cur, model_id),
                "top_k": build.top_k,
                "feasibility": _json(build.feasibility) if build.feasibility else None,
                "candidates": {k: _json(v) for k, v in build.candidates.items()},
                "states": {k: _json(v) for k, v in build.states.items()},
                "reused_from_spec_id": build.reused_from_spec_id,
                "spec_id": build.spec_id,
                "spec": _json(spec) if spec else None,
            }
            prep = None
            std_so = None
            std = getattr(build, "standard", None)
            if std is not None:
                std_so, spec_so = self._standard_objects(cur, std)
                mapping["spec_storage_object_id"] = spec_so
                prep = {"passed": True, "processing": std.processing, "applied": _json(std.applied),
                        "validation": _json(std.validation),
                        "standard": {"storage_object_id": std_so, "uri": std.storage.get("data_uri"),
                                     "content_hash": std.content_hash, "record_count": std.record_count,
                                     "columns": std.columns}}
            elif build.last_validation is not None:
                v = _json(build.last_validation)
                prep = {"passed": v.get("passed"), "validation": v,
                        "errors": [i for i in v.get("issues", []) if i.get("severity") == "error"]}
            step = getattr(build.current_step, "value", build.current_step)
            bid = self._build_id(cur, build.build_id)
            if bid is None:
                cur.execute(
                    """
                    INSERT INTO dataset_build (legacy_dataset_id, ai_model_version_id, current_step, mapping_result,
                                               preprocessing_result, standard_storage_object_id,
                                               created_at, updated_at, completed_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING dataset_build_id
                    """, (lid, version_id, step, self._jsonb(mapping), self._jsonb(prep), std_so,
                          build.created_at, build.updated_at, build.completed_at))
                bid = int(cur.fetchone()[0])
            else:
                cur.execute(
                    """
                    UPDATE dataset_build
                       SET legacy_dataset_id = %s, ai_model_version_id = %s, current_step = %s, mapping_result = %s,
                           preprocessing_result = CASE WHEN %s::jsonb IS NULL THEN preprocessing_result
                                                       ELSE COALESCE(preprocessing_result, '{}'::jsonb) || %s::jsonb END,
                           standard_storage_object_id = %s,
                           updated_at = %s, completed_at = %s
                     WHERE dataset_build_id = %s
                    """, (lid, version_id, step, self._jsonb(mapping), self._jsonb(prep), self._jsonb(prep), std_so,
                          build.updated_at, build.completed_at, bid))
            return bid

    def _standard_objects(self, cur, std: Any) -> tuple[Optional[int], Optional[int]]:
        """② 표준 데이터 파일 · 매핑 명세 파일 → storage_object (standard 버킷)."""
        st = std.storage or {}
        data_uri = st.get("data_uri") or std.stored_path
        bucket, key = self._location(data_uri)
        data_so = self.upsert_storage_object(cur, bucket=bucket, key=key, file_name=Path(key).name,
                                             size=st.get("data_bytes") or 0, content_hash=std.content_hash,
                                             object_type="standard", content_type="text/csv")
        spec_so = None
        if st.get("spec_uri"):
            sb, sk = self._location(st["spec_uri"])
            spec_so = self.upsert_storage_object(cur, bucket=sb, key=sk, file_name=Path(sk).name,
                                                 size=st.get("spec_bytes") or 0, content_hash=st.get("spec_sha256"),
                                                 object_type="mapping_spec", content_type="application/json")
        return data_so, spec_so

    # ------------------------------------------------------------------ 4. AI-Ready 생성
    @staticmethod
    def _sample_rows(path: str, fmt: str, n: int = 5) -> list[dict]:
        try:
            import pandas as pd

            if fmt == "csv":
                df = pd.read_csv(path, nrows=n)
            elif fmt == "parquet":
                df = pd.read_parquet(path).head(n)
            else:
                return []
            return json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
        except Exception:  # 미리보기는 부가 정보 — 실패해도 저장은 계속
            return []

    def _ready_id(self, cur, service_id: str) -> Optional[int]:
        cur.execute(
            "SELECT a.ai_ready_dataset_id FROM ai_ready_dataset a JOIN dataset_build b USING (dataset_build_id) "
            "WHERE b.preview_result->>'ai_ready_dataset_id' = %s ORDER BY a.ai_ready_dataset_id DESC LIMIT 1",
            (service_id,))
        row = cur.fetchone()
        return int(row[0]) if row else None

    def on_dataset(self, ds: Any) -> int:
        with self.tx() as cur:
            bid = self._build_id(cur, ds.build_id)
            if bid is None:
                raise AiWorksError(f"빌드 {ds.build_id} 가 dataset_build 에 없습니다")
            uri = ds.catalog.get("data_uri") or ds.stored_path
            bucket, key = self._location(uri)
            size = Path(ds.stored_path).stat().st_size if Path(ds.stored_path).exists() else 0
            so = self.upsert_storage_object(cur, bucket=bucket, key=key, file_name=Path(key).name, size=size,
                                            content_hash=ds.content_hash, object_type="ai_ready",
                                            content_type="text/csv" if ds.format == "csv" else None)
            aas_so = None
            if ds.catalog.get("aas_uri"):
                ab, ak = self._location(ds.catalog["aas_uri"])
                aas_so = self.upsert_storage_object(cur, bucket=ab, key=ak, file_name=Path(ak).name,
                                                    size=ds.catalog.get("aas_bytes") or 0,
                                                    content_hash=ds.catalog.get("aas_sha256"),
                                                    object_type="dataset_aas", content_type="application/json")
            cur.execute("SELECT ai_ready_dataset_id FROM ai_ready_dataset WHERE storage_object_id = %s", (so,))
            row = cur.fetchone()
            if row:
                rid = int(row[0])
                cur.execute("UPDATE ai_ready_dataset SET aas_storage_object_id = %s WHERE ai_ready_dataset_id = %s",
                            (aas_so, rid))
            else:
                cur.execute(
                    """
                    INSERT INTO ai_ready_dataset (dataset_build_id, storage_object_id, aas_storage_object_id, name, format,
                                                  version, record_count, column_count)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING ai_ready_dataset_id
                    """, (bid, so, aas_so, ds.name, ds.format, ds.version, ds.record_count, ds.column_count))
                rid = int(cur.fetchone()[0])
            lineage = ds.lineage or {}
            # 공통 · 특화 전처리 결과 파일(catalog.publish 가 ai-ready/.../preprocessing/ 에 올린 것)마다 storage_object 1행
            prep_objects: dict[str, int] = {}
            for name, info in (ds.catalog.get("preprocessing") or {}).items():
                pb, pk = self._location(info["uri"])
                prep_objects[name] = self.upsert_storage_object(
                    cur, bucket=pb, key=pk, file_name=name, size=info.get("bytes") or 0,
                    content_hash=info.get("sha256"), object_type="preprocessing_artifact",
                    content_type=info.get("content_type"))
            specialized_rec = dict(lineage.get("specialized") or {})
            specialized_rec.pop("artifacts_local", None)  # 이 서비스 안의 임시 경로 — DB 에는 저장소 행 번호로 남긴다
            specialized_rec["storage_object_ids"] = prep_objects
            prep = {"specialized": specialized_rec,
                    "ai_ready": {"storage_object_id": so, "aas_storage_object_id": aas_so,
                                 "content_hash": ds.content_hash, "record_count": ds.record_count}}
            preview = {
                "ai_ready_dataset_id": ds.ai_ready_dataset_id,
                "columns": ds.columns,
                "record_count": ds.record_count,
                "sample_rows": self._sample_rows(ds.stored_path, ds.format),
                "column_stats": [_json(c) for c in ds.validation.column_stats],
                "catalog": ds.catalog,
            }
            cur.execute(
                "UPDATE dataset_build SET preprocessing_result = COALESCE(preprocessing_result, '{}'::jsonb) || %s, "
                "preview_result = %s, updated_at = now() WHERE dataset_build_id = %s",
                (self._jsonb(prep), self._jsonb(preview), bid))
            return rid

    # ------------------------------------------------------------------ audit_log
    def _resolve_target(self, cur, target: str, target_id: str, detail: dict) -> Optional[int]:
        if target == "legacy_dataset":
            return self._legacy_id(cur, target_id)
        if target == "dataset_build":
            return self._build_id(cur, target_id)
        if target == "mapping_spec" and detail.get("build_id"):
            return self._build_id(cur, detail["build_id"])
        if target == "ai_ready_dataset":
            return self._ready_id(cur, target_id)
        return None

    def _audit(self, cur, action: str, target: str, target_label: str, target_id: Optional[int],
               detail: Optional[dict], actor: Optional[str] = None) -> None:
        uid = self.user_id(cur)
        result = "error" if action.endswith("_failed") else "ok"
        cur.execute(
            """
            INSERT INTO audit_log (occurred_at, actor_kind, actor_app_user_id, actor_label, action, target_table,
                                   target_id, target_label, result, detail)
            VALUES (now(), 'user', %s, %s, %s, %s, %s, %s, %s, %s)
            """, (uid, actor or current_user_email(self.settings), action, _TARGET_TABLE.get(target, target),
                  target_id, target_label, result, self._jsonb(detail or {})))

    def audit(self, action: str, target: str, target_id: str, detail: Optional[dict] = None,
              actor: Optional[str] = None) -> None:
        with self.tx() as cur:
            self._audit(cur, action, target, target_id, self._resolve_target(cur, target, target_id, detail or {}),
                        detail, actor)
