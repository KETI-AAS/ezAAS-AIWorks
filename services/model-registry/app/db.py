# 등록 행 쓰기. 한 트랜잭션에 모두 쓰고, 하나라도 실패하면 아무 행도 남기지 않는다.
# 이 파일만 psycopg 를 가져온다. 메시지와 로그에는 접속 문자열도 행 내용도 싣지 않는다.
import logging
from dataclasses import dataclass

import psycopg
from psycopg.types.json import Jsonb

from .errors import RegistrationError

log = logging.getLogger("model-registry")
# aas_instance (aas_identifier, version_label) 유일 제약. 같은 AAS 의 같은 판은 한 번만 등록한다(모델과 AAS 는 1:1).
AAS_VERSION_UNIQUE = "unique_hub_aas_instance_version"

UNDECIDED_DATASET = "urn:aiworks:dataset:undecided"
JSON_COLUMNS = (
    "contact_information",
    "kind_of_learning",
    "inputs",
    "outputs",
    "training_results",
    "details",
    "ai_type_specific_information",
)


@dataclass(frozen=True)
class ObjectRef:
    bucket: str
    key: str
    content_hash: str
    size_bytes: int
    file_name: str
    content_type: str


@dataclass(frozen=True)
class RegisteredIds:
    ai_model_id: int
    ai_model_version_id: int
    aas_composition_id: int
    aas_instance_id: int
    bundle_storage_object_id: int
    aasx_storage_object_id: int


def _upsert_object(conn: psycopg.Connection, ref: ObjectRef, actor_id: int) -> int:
    row = conn.execute(
        "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, content_hash,"
        " content_type, created_by_app_user_id, created_at)"
        " VALUES (%s,%s,%s,%s,%s,%s,%s, now())"
        " ON CONFLICT (bucket_name, object_key) DO NOTHING RETURNING storage_object_id",
        (ref.bucket, ref.key, ref.file_name, ref.size_bytes, ref.content_hash, ref.content_type, actor_id),
    ).fetchone()
    if row:
        return row[0]
    row = conn.execute(
        "SELECT storage_object_id FROM storage_object WHERE bucket_name=%s AND object_key=%s",
        (ref.bucket, ref.key),
    ).fetchone()
    conn.execute(
        "UPDATE storage_object SET purged_at=NULL, purged_by_app_user_id=NULL"
        " WHERE storage_object_id=%s AND purged_at IS NOT NULL",
        (row[0],),
    )
    return row[0]


def _insert_model(
    conn: psycopg.Connection,
    actor_id: int,
    name: str,
    task_type: str,
    product_id: str,
    bundle: ObjectRef,
    bundle_object_id: int,
    columns: dict,
) -> tuple[int, int]:
    model_id = conn.execute(
        "INSERT INTO ai_model (name, task_type, product_aas_identifier, updated_by_app_user_id)"
        " VALUES (%s,%s,%s,%s) RETURNING ai_model_id",
        (name, task_type, product_id, actor_id),
    ).fetchone()[0]
    values = [Jsonb(columns[c]) for c in JSON_COLUMNS]
    version_id = conn.execute(
        "INSERT INTO model_version (ai_model_id, storage_object_id, storage, content_hash, "
        + ", ".join(JSON_COLUMNS)
        + ") VALUES (%s,%s,%s,%s,"
        + ",".join(["%s"] * len(JSON_COLUMNS))
        + ") RETURNING ai_model_version_id",
        (model_id, bundle_object_id, f"s3://{bundle.bucket}/{bundle.key}", bundle.content_hash, *values),
    ).fetchone()[0]
    conn.execute(
        "UPDATE ai_model SET current_model_version_id=%s WHERE ai_model_id=%s", (version_id, model_id)
    )
    return model_id, version_id


def _insert_pair(
    conn: psycopg.Connection,
    actor_id: int,
    model_id: int,
    aas_identifier: str,
    aas_version_label: str,
    aas_json: dict,
) -> tuple[int, int]:
    dataset = conn.execute(
        "SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier=%s", (UNDECIDED_DATASET,)
    ).fetchone()
    if not dataset:
        raise RegistrationError(
            500, "registration.undecided_dataset_missing", "미정 데이터셋 행이 없다(마이그레이션 확인)"
        )
    composition_id = conn.execute(
        "INSERT INTO aas_composition (app_user_id, ai_dataset_id, ai_model_id)"
        " VALUES (%s,%s,%s) RETURNING aas_composition_id",
        (actor_id, dataset[0], model_id),
    ).fetchone()[0]
    instance_id = conn.execute(
        "INSERT INTO aas_instance (aas_composition_id, aas_identifier, version_label, aas_json)"
        " VALUES (%s,%s,%s,%s) RETURNING aas_instance_id",
        (composition_id, aas_identifier, aas_version_label, Jsonb(aas_json)),
    ).fetchone()[0]
    return composition_id, instance_id


def _write_all(conn: psycopg.Connection, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef,
               name: str, task_type: str, product_aas_identifier: str, columns: dict,
               aas_identifier: str, aas_version_label: str, aas_json: dict) -> RegisteredIds:
    if not conn.execute("SELECT 1 FROM app_user WHERE app_user_id=%s", (actor_id,)).fetchone():
        raise RegistrationError(403, "registration.unknown_actor", "등록할 수 없는 사용자다")
    bundle_object_id = _upsert_object(conn, bundle, actor_id)
    aasx_object_id = _upsert_object(conn, aasx, actor_id)
    model_id, version_id = _insert_model(
        conn, actor_id, name, task_type, product_aas_identifier, bundle, bundle_object_id, columns
    )
    composition_id, instance_id = _insert_pair(
        conn, actor_id, model_id, aas_identifier, aas_version_label, aas_json
    )
    return RegisteredIds(
        model_id, version_id, composition_id, instance_id, bundle_object_id, aasx_object_id
    )


def register_rows(db_url: str, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef, name: str,
                  task_type: str, product_aas_identifier: str, columns: dict, aas_identifier: str,
                  aas_version_label: str, aas_json: dict) -> RegisteredIds:
    """모델 한 벌의 등록 행을 한 트랜잭션에 쓴다. 실패하면 아무 행도 남지 않는다."""
    fields = {k: v for k, v in locals().items() if k != "db_url"}  # 서명의 키워드 인자 그대로
    missing = [c for c in JSON_COLUMNS if c not in columns]
    if missing:
        raise ValueError(f"columns 에 빠진 키: {', '.join(missing)}")
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            return _write_all(conn, **fields)
    except psycopg.errors.UniqueViolation as exc:
        if exc.diag.constraint_name != AAS_VERSION_UNIQUE:
            log.error("등록 DB 유일 제약: %s", exc.diag.constraint_name)
            raise RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다") from None
        raise RegistrationError(
            409, "registration.aas_already_registered", "같은 AAS 의 같은 판이 이미 등록돼 있다"
        ) from None
    except psycopg.OperationalError as exc:
        log.error("등록 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(
            503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True
        ) from None
    except psycopg.Error as exc:
        log.error("등록 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다") from None
