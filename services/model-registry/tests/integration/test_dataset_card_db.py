"""등록 뒤 데이터셋 글 저장 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: 화면이 이 경로를 부르는 순서(화면 시험), 동시 쓰기 경쟁."""
import pytest

from app import catalog_view, db_catalog
from app.dataset_card import apply_dataset_card
from app.db_dataset_card import write_dataset_card
from app.db_overrides import registration_owner
from app.errors import RegistrationError
from tests.integration.test_db import _dataset, _register

pytestmark = pytest.mark.pg

UNDECIDED = "urn:aiworks:dataset:undecided"
BODY = {"summary": "베어링 진동\n둘째 줄", "keywords": ["제조", "불량"], "visibility": "public"}


def _apply(db_url, vid, actor, body):
    return apply_dataset_card(vid, actor, body, registration_owner=lambda v: registration_owner(db_url, v),
                              write=lambda v, e, a: write_dataset_card(db_url, v, e, a))


def _row(conn, dataset_id):
    return conn.execute("SELECT description, tags, license, task_type FROM ai_dataset WHERE ai_dataset_id=%s", (dataset_id,)).fetchone()


def _card(conn, vid):
    return conn.execute("SELECT details -> '_registry' -> 'dataset_card' FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone()[0]


@pytest.fixture
def second_user(conn) -> int:
    return conn.execute("INSERT INTO app_user (email, created_at) VALUES ('u2@example.test', now()) RETURNING app_user_id").fetchone()[0]


def test_처음_저장은_데이터셋_행의_빈_개요_키워드를_채우고_등록에_항목을_남기고_다른_칸은_그대로이다(db_url, conn, actor_id):
    conn.execute("TRUNCATE audit_log")
    ids = _register(db_url, actor_id, dataset=_dataset())
    vid, ds = ids.ai_model_version_id, ids.ai_dataset_id
    before_row, before_ver = _row(conn, ds), conn.execute("SELECT xmin::text, metadata FROM dataset_version").fetchall()
    before_reg = conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone()[0]

    out = _apply(db_url, vid, actor_id, BODY)
    assert out == {"ai_model_version_id": vid, "ai_dataset_id": ds, "status": "written"}
    assert _row(conn, ds) == ("베어링 진동\n둘째 줄", ["제조", "불량"], before_row[2], before_row[3])  # license · task_type 그대로
    card = _card(conn, vid)
    assert {k: v for k, v in card.items() if k != "at"} == {
        "summary": "베어링 진동\n둘째 줄", "keywords": ["제조", "불량"], "visibility": "public", "actor": actor_id}
    after_reg = conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone()[0]
    after_reg["_registry"].pop("dataset_card")
    assert after_reg == before_reg  # dataset_version_id 를 비롯한 다른 _registry 값 · AAS 에서 온 칸은 그대로
    assert conn.execute("SELECT xmin::text, metadata FROM dataset_version").fetchall() == before_ver  # 판 행은 안 썼다
    audit = conn.execute("SELECT action, actor_app_user_id, target_table, target_id, detail FROM audit_log WHERE action='dataset.card'").fetchall()
    assert audit == [("dataset.card", actor_id, "model_version", vid, {"ai_dataset_id": ds, "status": "written"})]


def test_두번째_등록자가_다른_글을_저장하면_행은_그대로이고_자기_등록에만_남는다(db_url, conn, actor_id, second_user):
    a = _register(db_url, actor_id, dataset=_dataset())
    b = _register(db_url, second_user, aas_identifier="urn:test:aas:2", dataset=_dataset())  # 같은 제품 주소 -> 같은 데이터셋 행
    assert a.ai_dataset_id == b.ai_dataset_id
    _apply(db_url, a.ai_model_version_id, actor_id, BODY)
    first_row = _row(conn, a.ai_dataset_id)
    _apply(db_url, b.ai_model_version_id, second_user, {"summary": "둘째 사람 개요", "keywords": ["다른"], "visibility": "private"})
    assert _row(conn, a.ai_dataset_id) == first_row  # 처음 사람 것 그대로
    assert _card(conn, b.ai_model_version_id)["summary"] == "둘째 사람 개요" and _card(conn, b.ai_model_version_id)["actor"] == second_user
    assert _card(conn, a.ai_model_version_id)["summary"] == BODY["summary"]


def test_같은_호출을_두_번_해도_행과_항목이_같다(db_url, conn, actor_id):
    ids = _register(db_url, actor_id, dataset=_dataset())
    vid = ids.ai_model_version_id
    _apply(db_url, vid, actor_id, BODY)
    one = (_row(conn, ids.ai_dataset_id), {k: v for k, v in _card(conn, vid).items() if k != "at"})
    _apply(db_url, vid, actor_id, BODY)
    assert (_row(conn, ids.ai_dataset_id), {k: v for k, v in _card(conn, vid).items() if k != "at"}) == one
    _apply(db_url, vid, actor_id, {"summary": "고친 개요"})  # 같은 판에 다른 글은 항목을 통째로 덮는다(키워드 · 공개 범위는 비움). 행은 그대로
    assert _card(conn, vid)["summary"] == "고친 개요" and _card(conn, vid)["keywords"] == [] and _card(conn, vid)["visibility"] is None
    assert _row(conn, ids.ai_dataset_id)[:2] == one[0][:2]


def test_저장한_뒤_같은_데이터를_다시_등록해도_데이터셋_판을_다시_쓴다(db_url, conn, actor_id):
    first = _register(db_url, actor_id, dataset=_dataset())
    _apply(db_url, first.ai_model_version_id, actor_id, BODY)
    again = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", dataset=_dataset())
    assert (again.dataset_reused, again.aid_version_id) == (True, first.aid_version_id)
    assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 1


def test_데이터셋이_없는_등록은_409이고_미정_행을_건드리지_않는다(db_url, conn, actor_id):
    ids = _register(db_url, actor_id)  # 데이터셋 없이 -> 미정 데이터셋
    before = conn.execute("SELECT description, tags FROM ai_dataset WHERE product_aas_identifier=%s", (UNDECIDED,)).fetchone()
    with pytest.raises(RegistrationError) as e:
        _apply(db_url, ids.ai_model_version_id, actor_id, BODY)
    assert (e.value.status, e.value.code) == (409, "registration.no_dataset")
    assert conn.execute("SELECT description, tags FROM ai_dataset WHERE product_aas_identifier=%s", (UNDECIDED,)).fetchone() == before
    assert _card(conn, ids.ai_model_version_id) is None


def test_남의_판은_403이고_없는_판은_404이며_아무것도_쓰지_않는다(db_url, conn, actor_id, second_user):
    conn.execute("TRUNCATE audit_log")
    ids = _register(db_url, actor_id, dataset=_dataset())
    vid = ids.ai_model_version_id
    with pytest.raises(RegistrationError) as e:
        _apply(db_url, vid, second_user, BODY)
    assert (e.value.status, e.value.code) == (403, "registration.not_owner")
    with pytest.raises(RegistrationError) as e:
        _apply(db_url, vid + 99, actor_id, BODY)
    assert (e.value.status, e.value.code) == (404, "registration.not_found")
    assert _row(conn, ids.ai_dataset_id)[:2] == (None, None) and _card(conn, vid) is None
    assert conn.execute("SELECT count(*) FROM audit_log WHERE action='dataset.card'").fetchone()[0] == 0
    with pytest.raises(RegistrationError) as e:  # 쓰기 함수에 직접 와도 없는 판은 404
        write_dataset_card(db_url, vid + 99, {"summary": "x", "keywords": []}, actor_id)
    assert e.value.status == 404


def test_데이터셋_상세는_행의_개요_키워드와_처음_항목의_공개_범위를_읽는다(db_url, conn, actor_id, second_user):
    a = _register(db_url, actor_id, dataset=_dataset())
    b = _register(db_url, second_user, aas_identifier="urn:test:aas:2", dataset=_dataset())
    ds = a.ai_dataset_id
    none = db_catalog.get_dataset(db_url, ds)
    assert none["dataset_card"] is None and catalog_view.dataset_body(none, 10)["visibility"] is None
    _apply(db_url, b.ai_model_version_id, second_user, {"summary": "둘째가 먼저", "keywords": ["가"], "visibility": "private"})
    _apply(db_url, a.ai_model_version_id, actor_id, BODY)  # 번호가 작은 등록의 항목이 「처음」
    body = catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10)
    assert (body["description"], body["tags"], body["visibility"]) == ("둘째가 먼저", ["가"], "public")
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,dataset_card,visibility}', '\"internal\"') WHERE ai_model_version_id=%s",
                 (a.ai_model_version_id,))
    assert catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10)["visibility"] is None  # 낱말 밖은 없음


def _listed(db_url, ds):
    return next(d for d in catalog_view.datasets_body(db_catalog.list_datasets(db_url, 100))["items"] if d["ai_dataset_id"] == ds)


def test_데이터셋_목록과_상세는_받기_등록이_막는_값을_보이고_받기와_같은_등록을_본다(db_url, conn, actor_id, second_user):
    # 0304: 화면 값 = 받기가 막는 값. 고르기(가장 이른 등록)는 _BOUND_VERSION 그대로 — 고르기 정책은 사람 결정 전까지 바꾸지 않는다
    from app.db_dataset_file import read_download_target
    a = _register(db_url, actor_id, dataset=_dataset())
    b = _register(db_url, second_user, aas_identifier="urn:test:aas:2", dataset=_dataset())
    ds = a.ai_dataset_id
    assert _listed(db_url, ds)["visibility"] is None  # 기록 없음 — 어느 숫자에도 넣지 않는다
    _apply(db_url, a.ai_model_version_id, actor_id, {"visibility": "private"})
    _apply(db_url, b.ai_model_version_id, second_user, {"visibility": "public"})
    raw = db_catalog.get_dataset(db_url, ds)
    body = catalog_view.dataset_body(raw, 10)
    assert body["visibility"] == _listed(db_url, ds)["visibility"] == "private"
    assert raw["bound_version_id"] == raw["dataset"]["bound_version_id"] == a.ai_model_version_id  # 목록 덩이 = _BOUND_VERSION
    target = read_download_target(db_url, raw["bound_version_id"], "dataset")
    assert catalog_view.effective_visibility(target["first_details"], dataset=True) == body["visibility"]  # 받기가 보는 값과 같다
    assert body["visibility_differs"] is True


def test_등록마다_값이_같거나_다른_등록의_모델이_지워졌으면_다르다고_하지_않는다(db_url, conn, actor_id, second_user):
    a = _register(db_url, actor_id, dataset=_dataset())
    b = _register(db_url, second_user, aas_identifier="urn:test:aas:2", dataset=_dataset())
    ds = a.ai_dataset_id
    _apply(db_url, a.ai_model_version_id, actor_id, {"visibility": "public"})
    _apply(db_url, b.ai_model_version_id, second_user, {"visibility": "public"})
    assert catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10)["visibility_differs"] is False
    _apply(db_url, b.ai_model_version_id, second_user, {"visibility": "private"})
    assert catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10)["visibility_differs"] is True
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = %s", (b.ai_model_id,))
    assert catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10)["visibility_differs"] is False


def test_모델_목록은_상세와_같은_공개_범위를_싣는다(db_url, conn, actor_id):
    a = _register(db_url, actor_id, dataset=_dataset())
    # 등록이 X-Visibility 로 적는 자리(register.with_visibility) 그대로
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,visibility}', '{\"value\": \"private\", \"source\": \"user\"}')"
                 " WHERE ai_model_version_id=%s", (a.ai_model_version_id,))
    line = next(m for m in catalog_view.models_body(db_catalog.list_models(db_url, 100))["items"] if m["ai_model_id"] == a.ai_model_id)
    detail = catalog_view.model_body(db_catalog.get_model(db_url, a.ai_model_version_id), 10)
    assert line["visibility"] == detail["visibility"] == "private"
