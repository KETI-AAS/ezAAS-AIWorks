# 1단계 허브 목록 줄의 「제품 주소 없음」 표시(카드 0172 ②). 가짜로 본 것 · 못 보는 것: 순수 판정과 모양 묶기, SQL 결과를 흉내 낸 가짜 연결.
# 진짜 거울 표에서 센 25 건은 사람 스택 PG 읽기 전용 확인(검증 기록)이 본다.
from datetime import datetime, timezone

from app import db_hub, hub_view

T = datetime(2026, 11, 13, 5, 40, tzinfo=timezone.utc)
PLATE_SEM = "https://admin-shell.io/idta/SubmodelTemplate/AIModelNameplate/1/0"


def _plate(*elements, sem=PLATE_SEM, id_short="AIModelNameplateForManufacturing"):
    return {"idShort": id_short, "id": "sm-plate", "semanticId": {"keys": [{"value": sem}]}, "submodelElements": list(elements)}


def _uri(value):
    return {"idShort": "URIOfTheProduct", "modelType": "Property", "value": value}


def _row(key):
    return (key, f"m{key}", f"https://x/aas/{key}", f"A{key}", None, T, 3, "success", "N")


def test_제품_주소_값이_있으면_표시하지_않는다():
    assert hub_view.product_uri_missing([_plate(_uri("https://x/p/1"))]) is False


def test_값이_비었거나_칸이_없으면_표시한다():
    assert hub_view.product_uri_missing([_plate(_uri(""))]) is True
    assert hub_view.product_uri_missing([_plate(_uri("   "))]) is True
    assert hub_view.product_uri_missing([_plate({"idShort": "Other", "modelType": "Property", "value": "x"})]) is True


def test_컬렉션_안_깊은_칸도_등록처럼_찾는다():
    nested = {"idShort": "Details", "modelType": "SubmodelElementCollection", "value": [_uri("https://x/p/2")]}
    assert hub_view.product_uri_missing([_plate(nested)]) is False


def test_명판이_없거나_모르는_모양이면_다른_까닭이라_표시하지_않는다():
    assert hub_view.product_uri_missing([]) is False
    assert hub_view.product_uri_missing(None) is False
    assert hub_view.product_uri_missing([{"idShort": "Other", "id": "x", "submodelElements": []}]) is False
    two = [_plate(_uri("")), _plate(_uri(""))]
    assert hub_view.product_uri_missing(two) is False  # 명판 둘 — 등록은 nameplate_ambiguous 로 거절


def test_설정으로_더한_semanticId_명판도_같은_목록으로_찾는다():
    extra = "https://example.test/my-nameplate"
    plate = _plate(_uri(""), sem=extra, id_short="Custom")
    assert hub_view.product_uri_missing([plate]) is False  # 모르는 명판이라 못 찾음 = 다른 까닭
    assert hub_view.product_uri_missing([plate], (extra,)) is True


def test_목록_몸통은_쪽에_있는_줄마다_한_칸을_싣는다():
    raw = {"rows": [_row(1), _row(2), _row(3)], "total": 3, "total_not_deleted": 3, "contains": {}, "sync": None,
           "newest_updated_at": T,
           "submodels": {1: [_plate(_uri("https://x/p"))], 2: [_plate(_uri(""))]}}  # 3 은 서브모델 재료 없음
    items = hub_view.list_body(raw, 20, 0)["items"]
    assert [(i["instance_key"], i["product_uri_missing"]) for i in items] == [(1, False), (2, True), (3, False)]


def test_재료_칸이_없는_옛_모양_날_값도_목록은_그려진다():
    raw = {"rows": [_row(1)], "total": 1, "total_not_deleted": 1, "contains": {}, "sync": None, "newest_updated_at": T}
    assert hub_view.list_body(raw, 20, 0)["items"][0]["product_uri_missing"] is False


class _Conn:
    """execute 가 부른 SQL 글에 따라 정해 둔 줄을 준다. 읽기만 하는지 SQL 첫 낱말도 모은다."""

    def __init__(self, instance_rows, table_rows):
        self.instance_rows, self.table_rows, self.sql = instance_rows, table_rows, []

    def execute(self, sql, params):
        self.sql.append(sql.strip().split()[0].upper())
        rows = self.instance_rows if "aas_submodels_json" in sql else self.table_rows
        self.keys = params[0]
        return type("R", (), {"fetchall": lambda _s: rows})()


def test_인스턴스_칸이_차_있으면_그것을_쓰고_비면_서브모델_표를_풀어_쓴다():
    sm_a, sm_b = _plate(_uri("u")), _plate(_uri(""))
    conn = _Conn([(1, [sm_a])], [(2, [sm_b]), (2, {"idShort": "x"}), (2, 7)])
    out = db_hub._page_submodels(conn, [1, 2])
    assert out == {1: [sm_a], 2: [sm_b, {"idShort": "x"}]}  # 배열로 감싼 칸은 펴고, 객체 아닌 것은 버린다
    assert set(conn.sql) == {"SELECT"}


def test_서브모델_표에서는_명판_줄만_읽는다():
    # 한 쪽에 서브모델 JSON 을 다 읽으면 약 6 MB · 0.5 초 넘게 걸려서(11-30 실측) 명판(AIMN) 줄만 읽는다 — 판정은 명판만 본다
    assert "capa_submodel_type = 'AIMN'" in db_hub._PAGE_TABLE_SUBMODELS