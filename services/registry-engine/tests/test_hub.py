# 가짜로 본 것 · 못 보는 것: 가짜 Deps 로 경로의 상태 · 오류 꼴 · 값 묶기만 본다. 진짜 hub_ 표 SQL(찾기 · 지워진 것 숨김 · 쪽 나누기)은 pg 표시 시험(tests/integration/test_hub_db.py)이 본다.
import contextlib
import dataclasses
from datetime import datetime, timezone

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import db_hub, hub_view, main
from app.errors import RegistrationError
from app.register import Deps
from app.settings import Settings

H = {"X-Actor-User-Id": "1"}
T = datetime(2026, 11, 13, 5, 40, tzinfo=timezone.utc)


def _row(key=1, name="Delta Robot", deleted="N", status="success"):
    return (key, name, "https://x/aas/1", "DeltaAAS", "https://x/asset/1", T, 4, status, deleted)


def _raw(rows, contains=None, sync=(T, T, 0, None)):
    return {"rows": rows, "total": len(rows), "total_not_deleted": 335, "contains": contains or {}, "sync": sync, "newest_updated_at": T}


def test_목록_한_줄이_9월_견본_칸에_맞게_담긴다():
    item = hub_view.list_item(_row(7), ["AID", "AIMN"])
    assert item == {
        "instance_key": 7, "name": "Delta Robot", "aas_identifier": "https://x/aas/1", "aas_id_short": "DeltaAAS",
        "asset_id": "https://x/asset/1", "platform": "ezAAS Hub", "updated_at": T.isoformat(),
        "contains": ["AID", "AIMN"], "submodel_count": 4, "status": "success", "deleted": False, "product_uri_missing": False,
        "uploader_login": None, "already_registered": None,
    }


def test_이미_등록됨은_읽은_줄에만_참_거짓이고_못_읽었거나_모르면_null_이다():
    raw = {**_raw([_row(1), _row(2), _row(3)]), "registered": {1: True, 2: False}}
    assert [i["already_registered"] for i in hub_view.list_body(raw, 20, 0)["items"]] == [True, False, None]

    class _Denied:
        def transaction(self):
            return contextlib.nullcontext()

        def execute(self, *a):
            raise psycopg.errors.InsufficientPrivilege("permission denied")

    assert db_hub._page_registered(_Denied(), [1, 2]) == {}


def test_올린_사람_로그인은_있는_줄에만_싣고_못_읽으면_빈_값이다():
    raw = {**_raw([_row(1), _row(2)]), "uploaders": {1: "uploader@example.test"}}
    assert [i["uploader_login"] for i in hub_view.list_body(raw, 20, 0)["items"]] == ["uploader@example.test", None]

    class _Denied:
        def transaction(self):
            return contextlib.nullcontext()

        def execute(self, *a):
            raise psycopg.errors.InsufficientPrivilege("permission denied")

    assert db_hub._page_uploaders(_Denied(), [1, 2]) == {}


def test_이름이_비면_idShort_그것도_없으면_키가_이름이다():
    assert hub_view.list_item(_row(7, name=None), None)["name"] == "DeltaAAS"
    assert hub_view.list_item((7, None, None, None, None, None, None, None, "N"), None)["name"] == "7"


def test_지워진_표시와_실패_상태는_그대로_싣는다():
    item = hub_view.list_item(_row(deleted="Y", status="fail"), None)
    assert item["deleted"] is True and item["status"] == "fail" and item["contains"] == []


def test_동기화_멈춤은_연속_실패가_있을_때이고_기준_시각은_마지막_성공이다():
    ok = hub_view.sync_view((T, T, 0, None), T)
    assert ok["stalled"] is False and ok["as_of"] == T.isoformat()
    later = datetime(2026, 11, 23, 8, 13, tzinfo=timezone.utc)
    bad = hub_view.sync_view((T, later, 1464, "SchemaDriftError: 확인 후 --accept-schema"), T)
    assert bad["stalled"] is True and bad["as_of"] == T.isoformat() and bad["last_attempt_at"] == later.isoformat()
    assert bad["consecutive_failures"] == 1464 and bad["last_error"].startswith("SchemaDriftError")


def test_동기화_행이_없으면_멈춤을_모른다고_답한다():
    v = hub_view.sync_view(None, T)
    assert v["stalled"] is None and v["as_of"] is None and v["newest_hub_updated_at"] == T.isoformat()


def test_구조_묶기는_세_JSON_을_environment_로_엮고_모양이_다르면_빈_배열이다():
    body = hub_view.environment_body(5, ([{"id": "s"}], [{"id": "m"}], None, "N", "instance"), 10_000)
    assert body == {"instance_key": 5, "deleted": False, "submodels_source": "instance", "environment": {
        "assetAdministrationShells": [{"id": "s"}], "submodels": [{"id": "m"}], "conceptDescriptions": []}}
    one = hub_view.environment_body(5, ({"id": "s"}, "글자", [], "Y", "submodel_table"), 10_000)
    assert one["environment"]["assetAdministrationShells"] == [{"id": "s"}]
    assert one["environment"]["submodels"] == [] and one["deleted"] is True


def test_큰_구조는_싣지_않고_까닭을_준다():
    big = [{"id": str(i), "value": "x" * 100} for i in range(50)]
    body = hub_view.environment_body(5, (big, big, big, "N", "instance"), 1000)
    assert body == {"instance_key": 5, "deleted": False, "submodels_source": "instance", "environment": None,
                    "environment_omitted": "too_large"}


@pytest.fixture
def client():
    main._state.clear()
    seen = {}

    def lister(**kw):
        seen.update(kw)
        return _raw([_row(2), _row(1)], {2: ["AID"]})

    cols = {9: ([{"id": "s"}], [], [], "N", "instance")}

    def env(k, include_deleted=False):
        seen["env_include_deleted"] = include_deleted
        if k == 11 and not include_deleted:  # 표에는 있으나 목록 조건 밖
            raise RegistrationError(404, "registration.hub_instance_not_in_list", "조건 밖")
        return cols.get(k) or (cols[9] if k == 11 else None)

    main._state["deps"] = Deps(None, None, None, None, "postgresql://x", "bkt", None,
                               list_hub_instances=lister, hub_environment_columns=env)
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1, aasx_max_bytes=10_000)
    c = TestClient(main.app)
    c.seen = seen
    yield c
    main._state.clear()


def test_목록_경로가_쪽과_찾기_값을_어댑터에_넘기고_모양을_준다(client):
    r = client.get("/hub-instances?q=%20robot%20&limit=5&offset=10&include_deleted=true", headers=H)
    assert r.status_code == 200
    assert client.seen == {"q": "robot", "include_deleted": True, "limit": 5, "offset": 10}
    body = r.json()
    assert [i["instance_key"] for i in body["items"]] == [2, 1] and body["items"][0]["contains"] == ["AID"]
    assert body["total_not_deleted"] == 335  # 거르기 전 수가 응답에 실린다
    assert body["total"] == 2 and body["limit"] == 5 and body["offset"] == 10 and body["sync"]["stalled"] is False


def test_목록_기본값은_지워진_것을_숨기고_20개다(client):
    client.get("/hub-instances", headers=H)
    assert client.seen == {"q": "", "include_deleted": False, "limit": 20, "offset": 0}


@pytest.mark.parametrize("qs", ["limit=0", "limit=101", "limit=x", "offset=-1", "offset=x", "include_deleted=yes"])
def test_목록_경로가_잘못된_값은_400이다(client, qs):
    r = client.get(f"/hub-instances?{qs}", headers=H)
    assert r.status_code == 400 and r.json()["error"]["code"] == "registration.bad_request"


def test_행위자_머리글이_없으면_목록도_구조도_400이다(client):
    assert client.get("/hub-instances").status_code == 400
    assert client.get("/hub-instances/9/environment").status_code == 400


def test_구조_경로가_있는_것은_묶어_주고_없는_것은_404이고_키가_이상하면_400이다(client):
    ok = client.get("/hub-instances/9/environment", headers=H)
    assert ok.status_code == 200 and ok.json()["environment"]["assetAdministrationShells"] == [{"id": "s"}]
    assert ok.json()["aasx_source"] == "mirror"  # 0258: 1단계 안내 글이 고르는 설정(기본 mirror)
    main._state["settings"] = dataclasses.replace(main._state["settings"], hub_aasx_source="hub")
    assert client.get("/hub-instances/9/environment", headers=H).json()["aasx_source"] == "hub"
    miss = client.get("/hub-instances/10/environment", headers=H)
    assert miss.status_code == 404 and miss.json()["error"]["code"] == "registration.hub_instance_not_found"
    for bad in ("0", "abc", "-3", "99999999999999999999"):
        assert client.get(f"/hub-instances/{bad}/environment", headers=H).status_code == 400


def test_구조_경로가_목록_조건_밖이면_404_목록_밖_코드_include_deleted_면_연다(client):
    out = client.get("/hub-instances/11/environment", headers=H)
    assert out.status_code == 404 and out.json()["error"]["code"] == "registration.hub_instance_not_in_list"
    assert client.seen["env_include_deleted"] is False
    opened = client.get("/hub-instances/11/environment?include_deleted=true", headers=H)
    assert opened.status_code == 200 and client.seen["env_include_deleted"] is True
    assert client.get("/hub-instances/11/environment?include_deleted=yes", headers=H).status_code == 400


def test_DB_오류는_다른_길과_같은_503_이다():
    main._state.clear()

    def boom(**_kw):
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True)

    main._state["deps"] = Deps(None, None, None, None, "postgresql://x", "bkt", None, list_hub_instances=boom)
    try:
        r = TestClient(main.app).get("/hub-instances", headers=H)
    finally:
        main._state.clear()
    assert r.status_code == 503 and r.json()["error"]["retryable"] is True


def test_서브모델_표_칸은_감싼_배열도_객체도_풀고_객체가_아닌_것은_버린다():
    from app import db_hub

    got = db_hub._unwrap([[{"id": "a"}], {"id": "b"}, [], None, ["글자", {"id": "c"}]])
    assert [x["id"] for x in got] == ["a", "b", "c"]
