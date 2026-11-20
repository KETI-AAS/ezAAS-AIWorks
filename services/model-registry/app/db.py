# 등록 행 쓰기. 한 트랜잭션에 모두 쓰고, 하나라도 실패하면 아무 행도 남기지 않는다.
# 이 파일만 psycopg 를 가져온다. 메시지와 로그에는 접속 문자열도 행 내용도 싣지 않는다.
import logging
from dataclasses import dataclass

import psycopg
from psycopg.types.json import Jsonb

from .audit import write_audit
from .dataset import DatasetRows
from .db_contract import contracts_before_write, put_contracts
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
    ai_dataset_id: int | None = None  # 짝이 건 데이터셋(데이터셋이 없으면 미정 데이터셋)
    aid_version_id: int | None = None  # 데이터셋이 없으면 None
    dataset_reused: bool | None = None  # 같은 해시의 판을 다시 썼는가. 데이터셋이 없으면 None
    aid_version_label: str | None = None  # DB 에 실제로 적힌 판 이름(같은 이름이면 `-<해시 12>` 가 붙는다)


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


def _undecided_dataset_id(conn: psycopg.Connection) -> int:
    row = conn.execute(
        "SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier=%s", (UNDECIDED_DATASET,)
    ).fetchone()
    if not row:
        raise RegistrationError(
            500, "registration.undecided_dataset_missing", "미정 데이터셋 행이 없다(마이그레이션 확인)"
        )
    return row[0]


def _optional_json(value: dict | None) -> Jsonb | None:
    return None if value is None else Jsonb(value)


def _write_dataset(conn: psycopg.Connection, actor_id: int, rows: DatasetRows) -> tuple[int, int, bool, str]:
    """(ai_dataset_id, aid_version_id, 판을 다시 썼는가, 실제 판 이름). 데이터셋은 URI 로 찾고 없으면 만든다.

    storage 는 늘 빈 값이다: Registry 는 데이터 파일을 갖지 않는다.
    """
    row = conn.execute(
        "SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier=%s AND deleted_at IS NULL"
        " ORDER BY ai_dataset_id LIMIT 1",
        (rows.product_aas_identifier,),
    ).fetchone()
    if row:
        dataset_id = row[0]
    else:
        dataset_id = conn.execute(
            "INSERT INTO ai_dataset (name, task_type, product_aas_identifier, updated_by_app_user_id)"
            " VALUES (%s,%s,%s,%s) RETURNING ai_dataset_id",
            (rows.name, rows.task_type, rows.product_aas_identifier, actor_id),
        ).fetchone()[0]
    values = (
        _optional_json(rows.labeled),
        Jsonb(rows.size_information),
        Jsonb(rows.metadata),
        _optional_json(rows.contact_information),
        _optional_json(rows.boundary_conditions),
    )
    same = conn.execute(
        "SELECT aid_version_id, version FROM dataset_version WHERE aid_id=%s AND content_hash=%s"
        " ORDER BY aid_version_id LIMIT 1",
        (dataset_id, rows.content_hash),
    ).fetchone()
    keep = contracts_before_write(conn, dataset_id, same[0] if same else None)  # 메타를 덮기 전에 지킬 계약
    if same:
        version_id, reused, version = same[0], True, same[1]
        conn.execute(
            "UPDATE dataset_version SET labeled=%s, size_information=%s, metadata=%s,"
            " contact_information=%s, boundary_conditions=%s WHERE aid_version_id=%s",
            (*values, version_id),
        )
    else:
        version = rows.version
        if conn.execute(
            "SELECT 1 FROM dataset_version WHERE aid_id=%s AND version=%s", (dataset_id, version)
        ).fetchone():
            version = f"{version}-{rows.content_hash[:12]}"
        version_id, reused = conn.execute(
            "INSERT INTO dataset_version (aid_id, version, storage, content_hash, labeled, size_information,"
            " metadata, contact_information, boundary_conditions)"
            " VALUES (%s,%s,'',%s,%s,%s,%s,%s,%s) RETURNING aid_version_id",
            (dataset_id, version, rows.content_hash, *values),
        ).fetchone()[0], False
    if keep:
        put_contracts(conn, version_id, keep)
    conn.execute(
        "UPDATE ai_dataset SET current_dataset_version_id=%s WHERE ai_dataset_id=%s", (version_id, dataset_id)
    )
    return dataset_id, version_id, reused, version


def _insert_pair(
    conn: psycopg.Connection,
    actor_id: int,
    model_id: int,
    dataset_id: int,
    aas_identifier: str,
    aas_version_label: str,
    aas_json: dict,
) -> tuple[int, int]:
    composition_id = conn.execute(
        "INSERT INTO aas_composition (app_user_id, ai_dataset_id, ai_model_id)"
        " VALUES (%s,%s,%s) RETURNING aas_composition_id",
        (actor_id, dataset_id, model_id),
    ).fetchone()[0]
    instance_id = conn.execute(
        "INSERT INTO aas_instance (aas_composition_id, aas_identifier, version_label, aas_json)"
        " VALUES (%s,%s,%s,%s) RETURNING aas_instance_id",
        (composition_id, aas_identifier, aas_version_label, Jsonb(aas_json)),
    ).fetchone()[0]
    return composition_id, instance_id


def _write_all(conn: psycopg.Connection, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef,
               name: str, task_type: str, product_aas_identifier: str, columns: dict,
               aas_identifier: str, aas_version_label: str, aas_json: dict,
               dataset: DatasetRows | None = None, audit_action: str = "model.register",
               audit_extra: dict | None = None) -> RegisteredIds:
    if not conn.execute("SELECT 1 FROM app_user WHERE app_user_id=%s", (actor_id,)).fetchone():
        raise RegistrationError(403, "registration.unknown_actor", "등록할 수 없는 사용자다")
    bundle_object_id = _upsert_object(conn, bundle, actor_id)
    aasx_object_id = _upsert_object(conn, aasx, actor_id)
    model_id, version_id = _insert_model(
        conn, actor_id, name, task_type, product_aas_identifier, bundle, bundle_object_id, columns
    )
    if dataset is None:
        dataset_id, aid_version_id, reused, label = _undecided_dataset_id(conn), None, None, None
    else:
        dataset_id, aid_version_id, reused, label = _write_dataset(conn, actor_id, dataset)
    composition_id, instance_id = _insert_pair(
        conn, actor_id, model_id, dataset_id, aas_identifier, aas_version_label, aas_json
    )
    # 감사는 행을 쓴 같은 트랜잭션에서. 감사가 실패하면 등록 행도 남지 않는다
    write_audit(
        conn, actor_id=actor_id, action=audit_action, target_table="model_version", target_id=version_id,
        detail={"ai_model_id": model_id, "ai_dataset_id": dataset_id, "aid_version_id": aid_version_id,
                "aas_composition_id": composition_id, "aas_instance_id": instance_id, "dataset_reused": reused,
                **(audit_extra or {})},
    )
    return RegisteredIds(
        model_id, version_id, composition_id, instance_id, bundle_object_id, aasx_object_id,
        dataset_id, aid_version_id, reused, label,
    )


def actor_exists(db_url: str, actor_id: int) -> bool:
    """app_user 에 있는 사용자인가(올리기 경로의 가벼운 읽기). DB 오류는 등록과 같은 꼴로 바꾼다."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            return conn.execute("SELECT 1 FROM app_user WHERE app_user_id=%s", (actor_id,)).fetchone() is not None
    except psycopg.OperationalError as exc:
        log.error("행위자 확인 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("행위자 확인 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 읽기에 실패했다") from None


def register_rows(db_url: str, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef, name: str,
                  task_type: str, product_aas_identifier: str, columns: dict, aas_identifier: str,
                  aas_version_label: str, aas_json: dict, dataset: DatasetRows | None = None,
                  audit_action: str = "model.register", audit_extra: dict | None = None) -> RegisteredIds:
    """모델 한 벌의 등록 행을 한 트랜잭션에 쓴다(dataset 이 있으면 그 데이터셋에 판도 쓴다). 실패하면 아무 행도 남지 않는다.

    같은 트랜잭션에서 audit_log 한 행(행위자 = actor_id, 요청 ID = 지금 요청). audit_extra 는 허용 낱말(audit.py)만.
    """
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
