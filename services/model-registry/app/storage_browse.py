# 저장소 둘러보기(0270 · v1 화면 R13 · R14): 상세 「저장된 파일」 칸과 관리 화면이 부르는 읽기 길. 쓰기 · 지우기 길은 없다.
# DB 는 Deps 의 storage_* 로만 받는다(FastAPI · psycopg 를 모른다). 버킷은 우리 둘(모델 묶음 · 데이터셋 파일)만 — 다른 버킷 이름은 404.
# 내려받기의 공개 범위는 download.check_visibility 한 곳을 지난다: 객체를 쓰는 판 중 하나라도 받을 수 있으면 받는다
# (같은 내용은 sha256 열쇠 하나를 여러 등록이 함께 쓴다). 어느 판도 쓰지 않는 객체(올리고 아직 등록 안 한 것 등)는 올린 사람만.
import re
from typing import Any

from .download import Download, check_visibility, stream_object
from .errors import RegistrationError
from .register import Deps

REF_TABLES = ("model_version", "dataset_version")  # 상세 화면이 묻는 참조(v1 storage-files.tsx)
MAX_LIMIT = 500
_LABEL = {
    ("model_version", "storage_object_id"): "모델 판 {id} 모델 묶음",
    ("dataset_version", "storage_object_id"): "데이터셋 판 {id} 파일",
    ("train_result", "bundle_storage_object_id"): "학습 결과 {id} 모델 묶음",
    ("train_result", "aasx_storage_object_id"): "학습 결과 {id} AASX",
}
_BUCKET = re.compile(r"[a-z0-9][a-z0-9.-]{1,62}")


def _bad(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _not_found(message: str = "저장된 파일이 없다") -> RegistrationError:
    return RegistrationError(404, "storage.not_found", message)


def buckets_of(deps: Deps) -> tuple[str, ...]:
    names = [deps.bucket] + ([deps.dataset_store.bucket] if deps.dataset_store is not None else [])
    return tuple(dict.fromkeys(n for n in names if n))


def limit_of(raw: str | None, default: int = 100) -> int:
    if raw in (None, ""):
        return default
    if not raw.isdigit() or not 1 <= int(raw) <= MAX_LIMIT:
        raise _bad(f"limit 은 1~{MAX_LIMIT} 이어야 한다")
    return int(raw)


def ref_of(table: str | None, ref_id: str | None) -> tuple[str, int] | None:
    """ref_table · ref_id 는 둘 다 있거나 둘 다 없어야 한다. 표는 REF_TABLES 만."""
    if not table and not ref_id:
        return None
    if table not in REF_TABLES or not (ref_id or "").isdigit() or int(ref_id) <= 0:
        raise _bad("ref_table 은 model_version · dataset_version 중 하나, ref_id 는 양의 정수여야 한다")
    return table, int(ref_id)


def bucket_of(deps: Deps, name: str | None) -> str | None:
    """거르기 버킷 이름. 없으면 None, 우리 버킷이 아니면 404(남의 버킷이 있는지도 알리지 않는다)."""
    if not name:
        return None
    if not _BUCKET.fullmatch(name) or name not in buckets_of(deps):
        raise _not_found("없는 버킷이다")
    return name


def _iso(value: Any) -> str | None:
    return value.isoformat() if value is not None else None


def used_by(refs: list[dict]) -> list[dict[str, Any]]:
    return [{"table": r["tbl"], "column": r["col"], "id": r["ref_id"],
             "label": _LABEL.get((r["tbl"], r["col"]), "{id}").format(id=r["ref_id"])} for r in refs]


def object_item(row: dict, refs: list[dict]) -> dict[str, Any]:
    """객체 한 줄. 올린 사용자 번호는 싣지 않는다(목록은 로그인한 누구나 본다 — db_catalog 의 데이터셋 파일 줄과 같다)."""
    mine = [r for r in refs if r["oid"] == row["storage_object_id"]]
    return {
        "storage_object_id": row["storage_object_id"], "bucket_name": row["bucket_name"], "object_key": row["object_key"],
        "file_name": row["file_name"], "object_type": row["object_type"], "size_bytes": row["size_bytes"],
        "content_hash": row["content_hash"].strip() if isinstance(row["content_hash"], str) else None,
        "content_type": row["content_type"], "created_at": _iso(row["created_at"]), "created_by_app_user_id": None,
        "used_by": used_by(mine),
    }


def list_body(found: dict) -> dict[str, Any]:
    return {"items": [object_item(o, found["refs"]) for o in found["objects"]]}


def buckets_body(rows: list[dict]) -> dict[str, Any]:
    return {"items": [{"name": r["name"], "created_at": _iso(r["created_at"]), "object_count": int(r["object_count"]),
                       "size_bytes": int(r["size_bytes"]), "truncated": False} for r in rows]}


def bucket_listing(bucket: str, prefix: str, rows: list[dict], limit: int) -> dict[str, Any]:
    return {"bucket": bucket, "prefix": prefix, "truncated": len(rows) > limit,
            "items": [{"key": r["object_key"], "size_bytes": r["size_bytes"], "last_modified": _iso(r["created_at"]),
                       "storage_object_id": r["storage_object_id"]} for r in rows[:limit]]}


def check_access(deps: Deps, found: dict, actor: int) -> None:
    """객체를 쓰는 판 중 하나라도 공개 범위를 지나면 통과. 판이 없으면 올린 사람만. 모두 막히면 마지막 403 을 그대로."""
    refs = [r for r in found["refs"] if isinstance(r.get("model_version_id"), int)]
    if not refs:
        if found["object"].get("created_by_app_user_id") != actor:
            raise RegistrationError(403, "registration.not_owner", "어느 등록에도 쓰이지 않은 파일은 올린 사람만 받을 수 있다")
        return
    denied: RegistrationError | None = None
    for r in refs:
        target = deps.download_target(r["model_version_id"], "model")
        if target is None:
            continue
        try:
            check_visibility(deps, r["kind"], r["model_version_id"], actor, target["first_details"])
            return
        except RegistrationError as e:
            denied = e
    raise denied or RegistrationError(403, "registration.not_owner", "이 파일을 받을 수 있는 등록이 없다")


def open_object(deps: Deps, found: dict | None, actor: int) -> Download:
    if found is None:
        raise _not_found()
    check_access(deps, found, actor)
    return stream_object(deps, found["object"])
