# 등록 행 쓰기. 한 트랜잭션에 모두 쓰고, 하나라도 실패하면 아무 행도 남기지 않는다.
# 이 파일만 psycopg 를 가져온다. 메시지와 로그에는 접속 문자열도 행 내용도 싣지 않는다.
import json
import logging
from dataclasses import dataclass

import psycopg
from psycopg.types.json import Jsonb

from .audit import write_audit
from .dataset import DatasetRows
from .db_supersede import supersede_failed as _supersede_failed
from .db_contract import CONTRACT_KEY, contracts_before_write, put_contracts
from .errors import RegistrationError

log = logging.getLogger("registry-engine")
# aas_instance (aas_identifier, version_label) 유일 제약. 같은 AAS 의 같은 판은 한 번만 등록한다(모델과 AAS 는 1:1).
AAS_VERSION_UNIQUE = "unique_hub_aas_instance_version"

UNDECIDED_DATASET = "urn:aiworks:dataset:undecided"
# 같은 AAS 의 같은 판을 다시 등록할 때(0283) — 끝맺음과 갈 곳. 사람은 Admin 화면에서 먼저 등록한 판을 지운 뒤 다시 등록한다(지우기는 관리자만 · 서버 화면은 관리자가 없으면 403).
AAS_ALREADY_REGISTERED_MESSAGE = (
    "같은 AAS 의 같은 판이 이미 등록돼 있습니다. 먼저 등록한 판을 Admin 화면에서 지운 뒤 다시 등록합니다(지우기는 관리자만 할 수 있습니다)"
)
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
class DatasetFileRef:
    """등록이 데이터셋 판에 적는 파일 자리: 올리기가 쓴 storage_object 행 번호와 그 객체의 버킷 · 열쇠(0221)."""

    storage_object_id: int
    bucket: str
    key: str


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
    aid_version_label: str | None = None  # DB 에 적힌 판 이름(AAS 글 그대로, 같은 이름이 이미 있을 때만 ` (2)` 가 붙는다. 재사용이면 그 판의 이름)
    superseded_version_id: int | None = None  # 이 등록이 대신한 업로드 검사 실패 판(0262). 대신하지 않았으면 None
    dataset_name: str | None = None  # DB 에 저장된 데이터셋 이름(이미 있던 데이터셋이면 먼저 등록한 이름). 데이터셋이 없으면 None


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
    description: str | None = None,
    tags: list[str] | None = None,
    license: str | None = None,
) -> tuple[int, int]:
    model_id = conn.execute(
        "INSERT INTO ai_model (name, task_type, product_aas_identifier, updated_by_app_user_id, description, tags, license)"
        " VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING ai_model_id",
        (name, task_type, product_id, actor_id, description, tags, license),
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


LABEL_KEY = "aas_version_label"  # metadata._registry 안: 판 이름이 부딪혀 바뀌었을 때만 AAS 가 준 원래 이름을 둔다


FILE_KEY = "dataset_file"  # metadata._registry 안: 이 판의 파일에서 읽은 요약(0234). AAS 가 준 값이 아니다
_ADDED_KEYS = (LABEL_KEY, FILE_KEY)  # 저장할 때 우리가 더한 열쇠 — 판 견줌에서 뺀다


def metadata_matches(stored: dict, incoming: dict) -> bool:
    """저장된 판 metadata 가 이번 metadata 와 같은가. 학습 계약 열쇠와 우리가 더한 `_registry` 열쇠(_ADDED_KEYS)는 견주지 않는다.

    우리가 열쇠를 더한 판은 `_registry` 에 그것만 더 갖는다. 그것을 빼서 `_registry` 가 비면(이번 값에 `_registry` 가
    없을 때) `_registry` 째로 뺀다. 이름이 안 바뀐 옛 행은 그대로 견준다.
    """
    cmp = {k: v for k, v in stored.items() if k != CONTRACT_KEY}
    reg = cmp.get("_registry")
    if isinstance(reg, dict) and any(k in reg for k in _ADDED_KEYS):
        reg = {k: v for k, v in reg.items() if k not in _ADDED_KEYS}
        if reg or "_registry" in incoming:
            cmp["_registry"] = reg
        else:
            del cmp["_registry"]
    return cmp == incoming


def as_stored(value):
    """jsonb 로 적었다 읽은 꼴(튜플 → 목록 등). 저장된 칸과 견주기 전에 이번 값을 이 꼴로 맞춘다."""
    return None if value is None else json.loads(json.dumps(value))


def _free_label(taken: set[str], wanted: str) -> str:
    """같은 데이터셋에 쓰인 이름과 안 부딪히면 그대로, 부딪히면 `<이름> (2)`, `(3)` … 첫 빈 것."""
    if wanted not in taken:
        return wanted
    n = 2
    while f"{wanted} ({n})" in taken:
        n += 1
    return f"{wanted} ({n})"


def _write_dataset(conn: psycopg.Connection, actor_id: int, rows: DatasetRows,
                   dataset_file: DatasetFileRef | None = None,
                   file_summary: dict | None = None) -> tuple[int, int, bool, str, str]:
    """(ai_dataset_id, aid_version_id, 판을 다시 썼는가, 실제 판 이름, 저장된 데이터셋 이름). 데이터셋은 URI 로 찾고 없으면 만든다.

    같은 해시에 다섯 jsonb 칸(labeled · size_information · metadata · contact_information · boundary_conditions)이
    모두 같고, 파일(storage_object_id)도 같은 판이 있으면 그 판을 쓴다 — 판 행은 쓰지 않는다. 아니면 새 판을 더한다.
    파일이 같다는 것은 NULL 도 NULL 과 같다는 뜻이다(IS NOT DISTINCT FROM): 파일 없는 등록은 파일 없는 옛 판을 그대로 다시 쓰고,
    파일을 실은 등록은 파일 없는 옛 판을 고치지 않고 새 판을 만든다(옛 행을 건드리지 않는다).
    판 이름은 AAS 가 준 그대로다. 같은 데이터셋에 같은 이름이 이미 있을 때만 ` (2)` ` (3)` 을 붙이고,
    원래 이름은 metadata._registry.aas_version_label 에 둔다.
    새 판의 storage 는 파일이 있으면 s3://<버킷>/<열쇠> 와 storage_object_id, 없으면 빈 값 · NULL 이다.
    file_summary(파일에서 읽은 요약 · 0234)는 새 판의 metadata._registry.dataset_file 에만 적는다 — 다시 쓰는 판은 고치지 않는다.
    """
    # 처음 등록끼리는 잠글 행이 아직 없어 둘 다 새로 만든다(12-29 같은 주소가 두 줄). 주소로 먼저 줄을 세운다 — 트랜잭션이 끝나면 풀린다
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (f"ai_dataset:{rows.product_aas_identifier}",))
    # FOR UPDATE: 같은 데이터셋 등록을 줄 세운다. 판 이름 유일 조건이 있어서, 같은 이름을 동시에 등록하면 둘 다 같은 이름을 골라 부딪힌다
    row = conn.execute(
        "SELECT ai_dataset_id, name FROM ai_dataset WHERE product_aas_identifier=%s AND deleted_at IS NULL"
        " ORDER BY ai_dataset_id LIMIT 1 FOR UPDATE",
        (rows.product_aas_identifier,),
    ).fetchone()
    if row:
        dataset_id, name = row
    else:
        dataset_id, name = conn.execute(
            "INSERT INTO ai_dataset (name, task_type, product_aas_identifier, updated_by_app_user_id)"
            " VALUES (%s,%s,%s,%s) RETURNING ai_dataset_id, name",
            (rows.name, rows.task_type, rows.product_aas_identifier, actor_id),
        ).fetchone()
    # 같은 해시 + 다섯 칸이 모두 같은 판. 가장 앞 번호를 쓴다
    w_labeled, w_size, w_meta, w_contact, w_boundary = (as_stored(v) for v in (
        rows.labeled, rows.size_information, rows.metadata, rows.contact_information, rows.boundary_conditions))
    same = None
    file_id = dataset_file.storage_object_id if dataset_file else None
    for vid, label, labeled, size, meta, contact, boundary, stored_file in conn.execute(
        "SELECT aid_version_id, version, labeled, size_information, metadata, contact_information,"
        " boundary_conditions, storage_object_id FROM dataset_version WHERE aid_id=%s AND content_hash=%s"
        " ORDER BY aid_version_id",
        (dataset_id, rows.content_hash),
    ).fetchall():
        if (labeled == w_labeled and size == w_size and contact == w_contact and boundary == w_boundary
                and stored_file == file_id and metadata_matches(meta, w_meta)):  # None == None — IS NOT DISTINCT FROM
            same = (vid, label)
            break
    keep = contracts_before_write(conn, dataset_id, same[0] if same else None)  # 새 판 · 쓸 판에 옮길 계약
    if same:
        version_id, reused, version = same[0], True, same[1]  # 판 행은 쓰지 않는다
    else:
        taken = {r[0] for r in conn.execute("SELECT version FROM dataset_version WHERE aid_id=%s", (dataset_id,))}
        version = _free_label(taken, rows.version)
        metadata = rows.metadata
        if version != rows.version:  # 이름이 바뀐 판만 원래 이름을 남긴다
            reg = metadata.get("_registry")
            metadata = {**metadata, "_registry": {**(reg if isinstance(reg, dict) else {}), LABEL_KEY: rows.version}}
        if dataset_file and file_summary:
            reg = metadata.get("_registry")
            metadata = {**metadata, "_registry": {**(reg if isinstance(reg, dict) else {}), FILE_KEY: file_summary}}
        storage = f"s3://{dataset_file.bucket}/{dataset_file.key}" if dataset_file else ""
        version_id, reused = conn.execute(
            "INSERT INTO dataset_version (aid_id, version, storage, storage_object_id, content_hash, labeled,"
            " size_information, metadata, contact_information, boundary_conditions)"
            " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING aid_version_id",
            (dataset_id, version, storage, file_id, rows.content_hash, _optional_json(rows.labeled),
             Jsonb(rows.size_information), Jsonb(metadata), _optional_json(rows.contact_information),
             _optional_json(rows.boundary_conditions)),
        ).fetchone()[0], False
    # 데이터셋의 「현재」 는 마지막 등록이 쓴 판이 아니라 가장 높은(가장 나중에 생긴) 판이다 — 옛 판을 다시 쓰는 등록이
    # 현재를 되돌리지 않게(리뷰 11-26 · 관제 기본값). 모델은 등록 때 본 판에 따로 묶인다(_pin_dataset_version · 0147).
    current = conn.execute("SELECT max(aid_version_id) FROM dataset_version WHERE aid_id=%s", (dataset_id,)).fetchone()[0]
    if keep:
        put_contracts(conn, current, keep)  # 학습 계약은 현재 판 메타에 산다(엔진 · db_contract 가 현재 판을 읽음)
    conn.execute(
        "UPDATE ai_dataset SET current_dataset_version_id=%s WHERE ai_dataset_id=%s", (current, dataset_id)
    )
    return dataset_id, version_id, reused, version, name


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


def _pin_dataset_version(conn: psycopg.Connection, version_id: int, aid_version_id: int) -> None:
    """등록할 때 본 데이터셋 버전에 모델 버전을 묶는다(registry 0147 · 사람 11-26): details._registry.dataset_version_id.
    짝은 데이터셋을 가리키고 데이터셋의 현재 버전은 뒤 등록이 옮기므로, 엔진은 이 값이 있으면 이 버전을 읽는다(deployengine 0163).
    새 표 · 칸 없음 — 모델 버전 행의 details jsonb 안. 다른 _registry 값은 그대로 둔다."""
    conn.execute(
        "UPDATE model_version SET details = COALESCE(details, '{}'::jsonb) || jsonb_build_object('_registry',"
        " COALESCE(details -> '_registry', '{}'::jsonb) || jsonb_build_object('dataset_version_id', %s::bigint))"
        " WHERE ai_model_version_id = %s",
        (aid_version_id, version_id),
    )


def _write_all(conn: psycopg.Connection, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef,
               name: str, task_type: str, product_aas_identifier: str, columns: dict,
               aas_identifier: str, aas_version_label: str, aas_json: dict,
               dataset: DatasetRows | None = None, audit_action: str = "model.register",
               audit_extra: dict | None = None, description: str | None = None,
               tags: list[str] | None = None, license: str | None = None,
               dataset_file: DatasetFileRef | None = None,
               supersede_failed: bool = False) -> RegisteredIds:
    if not conn.execute("SELECT 1 FROM app_user WHERE app_user_id=%s", (actor_id,)).fetchone():
        raise RegistrationError(403, "registration.unknown_actor", "등록할 수 없는 사용자다")
    bundle_object_id = _upsert_object(conn, bundle, actor_id)
    aasx_object_id = _upsert_object(conn, aasx, actor_id)
    model_id, version_id = _insert_model(
        conn, actor_id, name, task_type, product_aas_identifier, bundle, bundle_object_id, columns, description, tags, license
    )
    if dataset is None:
        dataset_id, aid_version_id, reused, label, dataset_name = _undecided_dataset_id(conn), None, None, None, None
    else:
        found = (columns.get("details") or {}).get("_registry") or {}  # 등록이 모델 판에 적는 파일 요약을 데이터셋 판에도
        dataset_id, aid_version_id, reused, label, dataset_name = _write_dataset(
            conn, actor_id, dataset, dataset_file, found.get(FILE_KEY))
        _pin_dataset_version(conn, version_id, aid_version_id)
    superseded = (_supersede_failed(conn, actor_id=actor_id, aas_identifier=aas_identifier,
                                    version_label=aas_version_label, new_version_id=version_id)
                  if supersede_failed else None)  # 새 짝 INSERT 전에 — 대신하지 못하면 아래 INSERT 가 409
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
        dataset_id, aid_version_id, reused, label, superseded, dataset_name,
    )


def actor_exists(db_url: str, actor_id: int) -> bool:
    """app_user 에 있는 사용자인가(올리기 경로의 가벼운 읽기). DB 오류는 등록과 같은 꼴로 바꾼다."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            return conn.execute("SELECT 1 FROM app_user WHERE app_user_id=%s", (actor_id,)).fetchone() is not None
    except psycopg.OperationalError as exc:
        log.error("행위자 확인 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("행위자 확인 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 읽기에 실패했다") from None


def register_rows(db_url: str, *, actor_id: int, bundle: ObjectRef, aasx: ObjectRef, name: str,
                  task_type: str, product_aas_identifier: str, columns: dict, aas_identifier: str,
                  aas_version_label: str, aas_json: dict, dataset: DatasetRows | None = None,
                  audit_action: str = "model.register", audit_extra: dict | None = None,
                  description: str | None = None, tags: list[str] | None = None, license: str | None = None,
                  dataset_file: DatasetFileRef | None = None, supersede_failed: bool = False) -> RegisteredIds:
    """모델 한 벌의 등록 행을 한 트랜잭션에 쓴다(dataset 이 있으면 그 데이터셋에 판도 쓴다). 실패하면 아무 행도 남지 않는다.
    dataset_file 이 있으면 데이터셋 판에 그 파일 자리를 적는다(없으면 지금처럼 빈 storage · NULL).

    supersede_failed 면 같은 AAS 의 같은 판이 업로드 검사 실패 · 기록 없는 판일 때 그 판을 대신한다(db_supersede, 0262).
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
        raise RegistrationError(409, "registration.aas_already_registered", AAS_ALREADY_REGISTERED_MESSAGE) from None
    except psycopg.OperationalError as exc:
        log.error("등록 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(
            503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True
        ) from None
    except psycopg.Error as exc:
        log.error("등록 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다") from None
