# 허브 표에서 읽은 날 값 → 화면이 받는 모양. 순수 함수 — DB · 네트워크를 모른다.
# △ = 표에서 유추한 칸(카드 0124 칸 대응표): asset_id · platform · contains.
from typing import Any

from .aasx_pack import bind_environment
from . import nameplate
from .errors import RegistrationError
from .register import environment_fields

PLATFORM = "ezAAS Hub"  # △ 표에 플랫폼 칸이 없어 고정 글


def _iso(value: Any) -> str | None:
    return value.isoformat() if value is not None else None


def product_uri_missing(submodels: Any, semantic_ids: tuple[str, ...] = ()) -> bool:
    """등록이 마지막에 거절하는 「명판에 URIOfTheProduct 값 없음」(422 registration.product_uri_missing)인가. 등록과 같은 찾기 · 같은 semanticId 목록(nameplate.product_uri).
    명판이 없거나 둘 이상이면 다른 까닭의 거절이라 여기서는 False."""
    environment = {"submodels": submodels if isinstance(submodels, list) else []}
    try:
        nameplate.product_uri(environment, semantic_ids=semantic_ids)
    except RegistrationError as exc:
        return exc.code == "registration.product_uri_missing"
    return False


def list_item(row: tuple, contains: list[str] | None, product_missing: bool = False, uploader: str | None = None,
              registered: bool | None = None) -> dict[str, Any]:
    key, name, aas_identifier, aas_id_short, asset_id, updated_at, sub_count, status, deleted = row
    return {
        "instance_key": key,
        "name": name or aas_id_short or str(key),
        "aas_identifier": aas_identifier,
        "aas_id_short": aas_id_short,
        "asset_id": asset_id,  # △ aas_shells_json[0].assetInformation.globalAssetId
        "platform": PLATFORM,  # △
        "updated_at": _iso(updated_at),
        "contains": list(contains or []),  # △ hub_aas_instance_submodel.capa_submodel_type 모음
        "submodel_count": sub_count,
        "status": status,
        "deleted": deleted == "Y",
        "product_uri_missing": product_missing,  # 등록 마지막에 거절될 줄(제품 주소 없음) — 고를 수는 있다
        "uploader_login": uploader,  # hub_user.login_id(올린 사람, 비면 소유자). 못 읽거나 없으면 None
        "already_registered": registered,  # 지금 등록하면 「이미 등록됨」 으로 거절될 줄. 못 읽거나 모르면 None
    }


def sync_view(sync: tuple | None, newest_updated_at: Any) -> dict[str, Any]:
    """동기화 기준 시각 · 멈춤 표시. 기준 시각 = hub_sync_state(aas_instance).last_delta_run_at(마지막으로 읽기에 성공한 때).
    행이 없으면 as_of 는 None 이고 stalled 도 알 수 없다(None)."""
    if sync is None:
        return {"as_of": None, "stalled": None, "consecutive_failures": None, "last_attempt_at": None,
                "last_error": None, "newest_hub_updated_at": _iso(newest_updated_at)}
    delta_at, run_at, failures, error = sync
    return {
        "as_of": _iso(delta_at),
        "stalled": failures > 0,
        "consecutive_failures": failures,
        "last_attempt_at": _iso(run_at),
        "last_error": (error or "")[:200] or None,
        "newest_hub_updated_at": _iso(newest_updated_at),
    }


def list_body(raw: dict[str, Any], limit: int, offset: int, semantic_ids: tuple[str, ...] = ()) -> dict[str, Any]:
    submodels = raw.get("submodels") or {}
    uploaders = raw.get("uploaders") or {}
    registered = raw.get("registered") or {}
    return {
        "items": [list_item(r, raw["contains"].get(r[0]), product_uri_missing(submodels.get(r[0]), semantic_ids), uploaders.get(r[0]),
                            registered.get(r[0]))
                  for r in raw["rows"]],
        "total": raw["total"], "total_not_deleted": raw["total_not_deleted"], "limit": limit, "offset": offset,
        "sync": sync_view(raw["sync"], raw["newest_updated_at"]),
    }


def environment_body(instance_key: int, cols: tuple, limit: int) -> dict[str, Any]:
    """세 JSON 칸을 environment 로 묶는다. JSON 으로 쓴 바이트가 limit 을 넘으면 싣지 않고 까닭을 준다(AASX 올리기와 같은 꼴)."""
    shells, submodels, concepts, deleted, submodels_source = cols
    env = bind_environment(shells, submodels, concepts)
    return {"instance_key": instance_key, "deleted": deleted == "Y", "submodels_source": submodels_source,
            **environment_fields(env, limit)}
