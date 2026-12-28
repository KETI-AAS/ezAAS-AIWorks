# 가짜로 본 것 · 못 보는 것: 가짜 Deps 로 경로의 상태 · 오류 꼴 · 값 묶기만 본다. 진짜 SQL(마지막 판 · 가장 새 짝 · 미정 데이터셋 빼기 ·
# 읽기 전용 연결)은 pg 표시 시험(tests/integration/test_catalog_db.py)과 사람 스택 사본에 읽기로 돌린 확인이 본다.
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import catalog_view as cv
from app import main, nameplate
from app.errors import RegistrationError
from app.register import Deps
from app.settings import Settings

H = {"X-Actor-User-Id": "1"}
T = datetime(2026, 11, 10, 9, 32, tzinfo=timezone.utc)
AAS = {"assetAdministrationShells": [{"id": "urn:s"}], "submodels": [{"idShort": "AINAMEPLATE"}], "conceptDescriptions": []}


def _model(**kw):
    base = {
        "ai_model_id": 47, "name": "AI4I CatBoost", "task_type": "Classification", "license": None, "description": "", "tags": None,
        "created_at": T, "first_version_id": 55, "version_count": 4, "latest_version_id": 61, "version": "train-50", "version_created_at": T,
        "training_results": {"f1": 0.82, "roc_auc": 0.989, "accuracy": 0.992}, "details": {"train_run_id": 50},
        "kind_of_learning": {"Library": "catboost 1.2.10", "Algorithm": "CatBoostClassifier(depth=6)"},
        "inputs": {"FeatureNames": "Type; Air temperature [K]; Tool wear [min]"},
        "outputs": {"Dimension1": {"Result": {"en": "machine_failure", "ko": "기계 고장 예측"}}},
        "aas_composition_id": 49, "ai_dataset_id": 4, "dataset_name": "AI4I 2020", "aas_identifier": "urn:shell:1", "aas_version_label": "1.0",
        "readiness_state": "ready", "modality": "tabular", "problem_type": None,
    }
    return {**base, **kw}


def _dataset(**kw):
    base = {
        "ai_dataset_id": 4, "name": "AI4I 2020", "task_type": "classification", "license": None, "description": None, "tags": None,
        "created_at": T, "product_aas_identifier": "urn:d", "version_count": 1, "pair_count": 5, "aid_version_id": 3, "version": "1.0",
        "storage": "", "version_created_at": T, "size_information": {"NumberOfRecords": "10000", "NumberOfColumns": "7", "FileSizeBytes": "293115"},
        "labeled": {"Classification": {"Labels": {"Label1": {"ClassName": "1"}, "Label0": {"ClassName": "0"}}}},
        "contact_information": None, "boundary_conditions": None,
        "metadata": {"Name": "AI4I", "Source": "https://doi.org/x", "License": "CC BY 4.0", "Version": "1.0", "TargetVariable": "machine_failure",
                     "_registry": {"aas_storage": {"Format": "csv", "Location": "s3://b/k"}}},
    }
    return {**base, **kw}


def _pair(**kw):
    return {"aas_composition_id": 49, "ai_model_id": 47, "model_name": "AI4I CatBoost", "ai_dataset_id": 4, "dataset_name": "AI4I 2020",
            "aas_identifier": "urn:shell:1", "aas_version_label": "1.0", "created_at": T, **kw}


# ── 순수: 값 묶기 ──
def test_학습에_쓰인_횟수는_그대로_싣고_없으면_0이다():
    assert cv.model_item(_model(train_use_count=3))["train_use_count"] == 3
    assert cv.model_item(_model())["train_use_count"] == 0


def test_성능은_숫자_칸과_HoldoutMetrics_글자_숫자만_건수는_뺀다():
    assert cv.metrics_of({"f1": 0.8, "roc_auc": "0.98"}) == {"f1": 0.8, "roc_auc": 0.98}
    held = {"Dataset": "AI4I", "TrainRows": "8000", "HoldoutMetrics": {"rows": "2000", "accuracy": "0.991", "true_positives": "24", "r2": "0.82"}}
    assert cv.metrics_of(held) == {"accuracy": 0.991, "r2": 0.82}


def test_엔진_학습_결과_한_줄_글의_test_값을_성능으로_읽는다():
    line = "test: accuracy=0.975, f1=0.9, rows=2000; valid: accuracy=0.5; verdict: passed (threshold 0.9)"
    assert cv.metrics_of({"TrainingResult": line}) == {"accuracy": 0.975, "f1": 0.9}
    # 숫자 칸이 이미 있으면 그 값이 먼저다 · test 가 없거나 글자가 아니면 빈 칸
    assert cv.metrics_of({"accuracy": 0.8, "TrainingResult": line})["accuracy"] == 0.8
    assert cv.metrics_of({"TrainingResult": "verdict: passed"}) == {} and cv.metrics_of({"TrainingResult": ["x"]}) == {}


def test_성능이_없거나_모양이_다르면_빈_칸이다():
    assert cv.metrics_of(None) == {} and cv.metrics_of({}) == {} and cv.metrics_of([1]) == {}
    assert cv.metrics_of({"a": True, "b": float("nan"), "c": "x"}) == {}


def test_모델_한_줄은_표_칸만_싣고_없는_칸은_None_빈_목록이다():
    item = cv.model_item(_model())
    assert item["framework"] == "catboost" and item["algorithm"].startswith("CatBoostClassifier")
    assert item["input_features"] == ["Type", "Air temperature [K]", "Tool wear [min]"] and item["output_notes"] == ["기계 고장 예측"]
    assert item["metrics"] == {"f1": 0.82, "roc_auc": 0.989, "accuracy": 0.992} and item["tags"] == []
    assert item["pair"]["aas_composition_id"] == 49 and item["serving"]["readiness_state"] == "ready"
    assert item["latest_version"]["ai_model_version_id"] == 61
    assert item["file_extension"] is None and item["program_language"] is None and item["description"] == ""


def test_모델_줄의_준비_실패는_읽은_값이고_칸이_없으면_아니다():
    assert cv.model_item(_model())["prep_failed"] is False
    assert cv.model_item(_model(prep_failed=True, readiness_state=None))["prep_failed"] is True


def test_기준_답_없이_올린_판만_serving_에_answer_check_가_실린다():
    assert "answer_check" not in cv.model_item(_model())["serving"]
    assert cv.model_item(_model(answer_check="answers_not_compared"))["serving"]["answer_check"] == "answers_not_compared"


def test_명판에_프레임워크가_있으면_그것이_먼저이고_짝이_없으면_짝_칸이_None이다():
    item = cv.model_item(_model(details={"ai_framework": "CatBoost", "file_extension": ".cbm", "program_language": "Python 3.12"},
                                aas_composition_id=None, ai_dataset_id=None, readiness_state=None, latest_version_id=None))
    assert item["framework"] == "CatBoost" and item["file_extension"] == ".cbm" and item["program_language"] == "Python 3.12"
    assert item["pair"] is None and item["dataset"] is None and item["serving"] is None and item["latest_version"] is None


def test_마지막_판에_명판_칸이_없으면_처음_등록한_판의_값을_쓴다():
    trained = _model(details={"train_run_id": 50}, kind_of_learning={}, outputs={},
                     first_details={"ai_framework": "CatBoost", "file_extension": ".cbm", "program_language": "Python 3.12"},
                     first_kol={"Algorithm": "CatBoostClassifier(depth=6)"},
                     first_outputs={"Dimension1": {"Result": {"ko": "고장 예측"}}})
    item = cv.model_item(trained)
    assert (item["framework"], item["file_extension"], item["program_language"]) == ("CatBoost", ".cbm", "Python 3.12")
    assert item["algorithm"].startswith("CatBoostClassifier") and item["output_notes"] == ["고장 예측"]
    # 마지막 판에 있으면 그것이 먼저다
    assert cv.model_item(_model(details={"ai_framework": "LightGBM"}, first_details={"ai_framework": "CatBoost"}))["framework"] == "LightGBM"


def _registered_details(**values):
    """등록이 명판 Details 를 옮긴 값(nameplate.extract). DB 왕복은 안 본다."""
    props = [{"modelType": "Property", "idShort": k, "valueType": "xs:string", **({"value": v} if v else {})} for k, v in values.items()]
    sm = {"id": "urn:sm:np", "idShort": "AINAMEPLATE", "submodelElements": [{"modelType": "SubmodelElementCollection", "idShort": "Details", "value": props}]}
    return nameplate.extract({"submodels": [sm]})["columns"]["details"]


_SHOWN = ("framework", "file_extension", "program_language")


@pytest.mark.parametrize("details", [
    _registered_details(AIFramework="CatBoost 1.2", FileExtension=".cbm", ProgramLanguage="Python 3.12"),
    {"ai_framework": "CatBoost 1.2", "file_extension": ".cbm", "program_language": "Python 3.12"},
    {"AiFramework": "CatBoost 1.2", "ModelFileExtension": ".cbm", "programming-language": "Python 3.12"},
    {"AIFramework": None, "ai_framework": "CatBoost 1.2", "FileExtension": "", "file_extension": ".cbm", "ProgramLanguage": "Python 3.12"},
], ids=["등록이_넣는_명판_이름", "옛_밑줄_이름", "엔진이_받는_다른_적기", "빈_칸은_건너뛰고_값이_든_쪽"])
def test_명판_이름과_옛_밑줄_이름_모두_목록_상세_판_줄에_나온다(details):
    want = ["CatBoost 1.2", ".cbm", "Python 3.12"]
    here, first = _model(details=details, kind_of_learning={}), _model(details={"train_run_id": 50}, kind_of_learning={}, first_details=details)
    for row in cv.models_body([here, first])["items"]:
        assert [row[k] for k in _SHOWN] == want
    version = {"ai_model_version_id": 1, "version": "1", "created_at": T, "details": details}
    body = cv.model_body({"model": here, "versions": [version], "pairs": [], "aas_json": None}, 10_000)
    assert [body[k] for k in _SHOWN] == want and body["versions"][0]["framework"] == "CatBoost 1.2"


def test_명판_이름만_있고_값이_없으면_None이다():
    item = cv.model_item(_model(details=_registered_details(AIFramework=None, FileExtension=None, ProgramLanguage=None), kind_of_learning={}))
    assert [item[k] for k in _SHOWN] == [None, None, None]  # 화면은 「—」


def test_데이터셋_한_줄은_건수_열_수_클래스_출처를_글자_숫자에서_읽고_저장_위치는_싣지_않는다():
    item = cv.dataset_item(_dataset())
    assert (item["records"], item["columns"], item["file_size_bytes"]) == (10000, 7, 293115)
    assert item["label_classes"] == ["0", "1"] and item["labeled"] is True and item["target"] == "machine_failure"
    assert item["source"] == "https://doi.org/x" and item["source_license"] == "CC BY 4.0" and item["file_format"] == "csv"
    assert "s3://" not in str(item)


def test_데이터셋_크기가_rows_칸이면_그것을_쓰고_판이_없으면_빈_칸이다():
    assert cv.dataset_item(_dataset(size_information={"rows": 10000}))["records"] == 10000
    bare = cv.dataset_item(_dataset(aid_version_id=None, version=None, size_information=None, metadata=None, labeled=None))
    assert bare["version"] is None and bare["records"] is None and bare["labeled"] is None and bare["label_classes"] == []


def test_AAS_는_세_목록을_environment_로_묶고_없거나_크면_까닭을_준다():
    assert cv.aas_fields(AAS, 10_000)["environment"]["submodels"] == [{"idShort": "AINAMEPLATE"}]
    assert cv.aas_fields(None, 10_000) == {"environment": None, "environment_omitted": "missing"}
    assert cv.aas_fields([1], 10_000)["environment_omitted"] == "bad_shape"
    assert cv.aas_fields(AAS, 10) == {"environment": None, "environment_omitted": "too_large"}


def test_짝_상세는_AAS_를_맨_위_한_번만_싣는다():
    body = cv.pair_body({"pair": _pair(), "aas_json": AAS, "model": {"model": _model(), "versions": [], "pairs": [_pair()], "aas_json": AAS},
                         "dataset": None}, 10_000)
    assert body["environment"] is not None and "environment" not in body["model"] and body["dataset"] is None


def test_모델_상세는_처음_등록한_판의_고친_칸을_싣고_없거나_모양이_다르면_빈_사전이다():
    fixed = {"output_target": {"value": "label", "source": "user", "aas_value": "Torque", "conflict": "output_target", "actor": 7, "at": "t"}}
    raw = lambda first: {"model": _model(first_details=first), "versions": [], "pairs": [], "aas_json": None}  # noqa: E731
    assert cv.model_body(raw({"_registry": {"overrides": fixed}}), 10_000)["overrides"] == fixed
    for first in (None, {}, {"_registry": {}}, {"_registry": {"overrides": "x"}}):
        assert cv.model_body(raw(first), 10_000)["overrides"] == {}
    assert cv.model_body(raw({"_registry": {"overrides": {"a": 1}}}), 10_000)["overrides"] == {}


# ── 경로 ──
@pytest.fixture
def client():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1_000_000)
    yield TestClient(main.app)
    main._state.clear()


def _use(**fns):
    main._state["deps"] = Deps(store=None, hub=None, register_rows=None, prepare=None, db_url="", bucket="", actor_exists=None, **fns)


def test_목록_셋은_행위자_머리글이_있어야_하고_limit_범위를_본다(client):
    _use(catalog_models=lambda n, q: [], catalog_datasets=lambda n, q: [], catalog_pairs=lambda n: [])
    for path in ("models", "datasets", "pairs"):
        assert client.get(f"/catalog/{path}").status_code == 400
        assert client.get(f"/catalog/{path}", headers=H).json() == {"items": []}
        assert client.get(f"/catalog/{path}?limit=0", headers=H).status_code == 400
        assert client.get(f"/catalog/{path}?limit=201", headers=H).status_code == 400


def test_모델_목록과_상세는_판_번호로_읽고_없으면_404이다(client):
    seen = []
    _use(catalog_models=lambda n, q: seen.append(n) or [_model()],
         catalog_model=lambda v: {"model": _model(), "versions": [], "pairs": [_pair()], "aas_json": AAS} if v == 55 else None)
    assert client.get("/catalog/models?limit=7", headers=H).json()["items"][0]["name"] == "AI4I CatBoost" and seen == [7]
    body = client.get("/catalog/models/55", headers=H).json()
    assert body["first_version_id"] == 55 and body["pairs"][0]["aas_composition_id"] == 49 and body["environment"]["submodels"]
    assert client.get("/catalog/models/56", headers=H).json()["error"]["code"] == "registration.not_found"
    assert client.get("/catalog/models/abc", headers=H).status_code == 400
    assert client.get("/catalog/models/0", headers=H).status_code == 400


def test_대신된_판_길은_새_판_번호를_200으로_주고_안내할_것이_없으면_404이다(client):
    _use(catalog_superseded=lambda v: 90 if v == 5 else None)
    assert client.get("/catalog/models/5/superseded", headers=H).json() == {"superseded_by": 90}
    for v in (6, 90):  # 지운 판 · 없는 번호 · 살아 있는 판은 모두 같은 404(구별해서 말하지 않는다)
        r = client.get(f"/catalog/models/{v}/superseded", headers=H)
        assert r.status_code == 404 and r.json()["error"]["code"] == "registration.not_found"


def test_대신된_판_길은_행위자_머리글과_양의_정수_번호를_본다(client):
    _use(catalog_superseded=lambda v: 90)
    assert client.get("/catalog/models/5/superseded").status_code == 400
    for bad in ("abc", "0", "-1"):
        assert client.get(f"/catalog/models/{bad}/superseded", headers=H).status_code == 400


def test_데이터셋과_짝_상세도_번호를_보고_없으면_404이다(client):
    _use(catalog_dataset=lambda i: {"dataset": _dataset(), "versions": [], "pairs": [], "aas_json": None} if i == 4 else None,
         catalog_pair=lambda i: ({"pair": _pair(), "aas_json": AAS, "model": None, "dataset": None} if i == 49 else None))
    assert client.get("/catalog/datasets/4", headers=H).json()["records"] == 10000
    assert client.get("/catalog/datasets/4", headers=H).json()["environment_omitted"] == "missing"
    assert client.get("/catalog/datasets/5", headers=H).status_code == 404
    assert client.get("/catalog/pairs/49", headers=H).json()["aas_identifier"] == "urn:shell:1"
    assert client.get("/catalog/pairs/50", headers=H).status_code == 404
    assert cv.pair_item(_pair(ai_model_version_id=55))["ai_model_version_id"] == 55  # 관리 화면의 삭제가 부르는 번호(0254)
    assert client.get("/catalog/pairs/-1", headers=H).status_code == 400


def test_DB_가_닿지_않으면_재시도_표시_있는_503이다(client):
    def boom(_n, _q):
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True)

    _use(catalog_models=boom)
    r = client.get("/catalog/models", headers=H)
    assert r.status_code == 503 and r.headers["retry-after"] == "5" and r.json()["error"]["retryable"] is True


def test_찾는_글은_앞뒤_빈칸을_떼어_넘기고_비면_거르지_않으며_너무_길거나_제어_글자는_400이다(client):
    seen = []
    _use(catalog_models=lambda n, q: seen.append(("m", q)) or [], catalog_datasets=lambda n, q: seen.append(("d", q)) or [])
    for path, mark in (("models", "m"), ("datasets", "d")):
        for sent, want in (("%20%EC%A7%84%EB%8F%99%20", "진동"), ("%20%20", None), ("", None), ("a" * 100, "a" * 100)):
            assert client.get(f"/catalog/{path}?q={sent}", headers=H).status_code == 200
            assert seen.pop() == (mark, want)
        for bad in ("a" * 101, "a%00b", "a%0Ab"):
            assert client.get(f"/catalog/{path}?q={bad}", headers=H).status_code == 400
    assert seen == []


def test_줄_수_길은_행위자_머리글이_있어야_하고_세_수만_싣는다(client):
    _use(catalog_counts=lambda: {"models": 3, "datasets": 2, "pairs": 1, "extra": 9})
    assert client.get("/catalog/counts").status_code == 400
    assert client.get("/catalog/counts", headers=H).json() == {"models": 3, "datasets": 2, "pairs": 1}


# 연결 시간 초과만 한 번 다시 붙는다(11-28 시험 스택 503 두 번 — registry 0171). 가짜 connect 로 몇 번 불렸는지만 본다.
def _fake_connect(monkeypatch, outcomes):
    import psycopg

    from app import db_catalog

    calls = []

    def connect(*_a, **_kw):
        calls.append(1)
        out = outcomes[len(calls) - 1]
        if isinstance(out, Exception):
            raise out
        return out

    monkeypatch.setattr(db_catalog.psycopg, "connect", connect)
    return db_catalog, calls, psycopg


def test_목록_읽기_연결_시간_초과는_한_번_다시_붙는다(monkeypatch):
    import psycopg

    db_catalog, calls, _ = _fake_connect(monkeypatch, [psycopg.errors.ConnectionTimeout("t"), "conn"])
    assert db_catalog._connect("postgresql://x") == "conn" and len(calls) == 2


def test_두_번_다_시간_초과면_재시도_표시_있는_503이다(monkeypatch):
    import psycopg

    db_catalog, calls, _ = _fake_connect(monkeypatch, [psycopg.errors.ConnectionTimeout("t"), psycopg.errors.ConnectionTimeout("t")])
    with pytest.raises(RegistrationError) as got:
        db_catalog.list_models("postgresql://x", 5)
    assert got.value.status == 503 and got.value.code == "registration.db_unavailable" and len(calls) == 2


def test_시간_초과가_아닌_연결_오류는_다시_붙지_않는다(monkeypatch):
    import psycopg

    db_catalog, calls, _ = _fake_connect(monkeypatch, [psycopg.OperationalError("refused"), "conn"])
    with pytest.raises(RegistrationError) as got:
        db_catalog.list_models("postgresql://x", 5)
    assert got.value.status == 503 and len(calls) == 1


def test_명판_회귀_묶음을_읽고_출처를_aas_로_적는다():
    tr = {"RegressionMetrics": {"MAPE": "1.25%", "RMSE": "0.0421", "MAE": "0.0312", "R2": "0.91"}}
    assert cv.metrics_of(tr) == {"mape": 1.25, "rmse": 0.0421, "mae": 0.0312, "r2": 0.91}
    assert cv.metrics_source(tr) == "aas"


def test_명판_회귀_묶음이_없으면_빈_칸이고_출처도_없다():
    for tr in ({}, None, {"RegressionMetrics": {}}, {"RegressionMetrics": "없음"}, {"ClassificationMetrics": {"Accuracy": "0.9"}}):
        assert cv.metrics_of(tr) == {} and cv.metrics_source(tr) is None


def test_명판_회귀_묶음의_숫자_아닌_값과_단위_모를_mape_는_버린다():
    tr = {"RegressionMetrics": {"RMSE": "N/A", "MAE": "", "MAPE": "1.25", "R2": True, "Other": "3"}}
    assert cv.metrics_of(tr) == {} and cv.metrics_source(tr) is None


def test_잰_값이_있으면_명판_묶음을_섞지_않는다():
    tr = {"accuracy": 0.991, "roc_auc": "0.9799", "RegressionMetrics": {"RMSE": "0.5"}}
    assert cv.metrics_of(tr) == {"accuracy": 0.991, "roc_auc": 0.9799}
    assert cv.metrics_source(tr) is None


def test_model_list_line_carries_user_overrides():
    fixed = {"ai_framework": {"source": "user", "value": "catboost", "aas_value": "scikit-learn 1.7"}}
    assert cv.models_body([_model(first_details={"_registry": {"overrides": fixed}})])["items"][0]["overrides"] == fixed
    assert cv.models_body([_model(first_details=None)])["items"][0]["overrides"] == {}


def test_model_detail_carries_training_lineage():
    row = {"ai_model_version_id": 76, "train_run_id": 60, "base_ai_model_version_id": 75, "base_model_name": "base",
           "ai_ready_dataset_id": 9, "dataset_name": "data", "trained_by": 43}
    raw = {"model": _model(), "versions": [], "pairs": [], "aas_json": None, "lineage": [row, {**row, "base_ai_model_version_id": None}]}
    first, scratch = cv.model_body(raw, 10_000)["lineage"]
    assert first == {"ai_model_version_id": 76, "train_run_id": 60, "base": {"ai_model_version_id": 75, "model_name": "base"},
                     "ai_ready_dataset_id": 9, "dataset_name": "data", "trained_by": 43}
    assert scratch["base"] is None
    assert cv.model_body({**raw, "lineage": []}, 10_000)["lineage"] == []


def _dataset_line(**kw):
    return cv.datasets_body([_dataset(**kw)])["items"][0]


def test_정답_열은_MetaData_한_층_아래_TargetVariable_도_읽는다():
    assert _dataset_line(metadata={"AdditionalInformation": {"TargetVariable": "y_col"}})["target"] == "y_col"


def test_정답_열은_등록_때_정한_열이_AAS_보다_먼저다():
    labeled = {"_registry": {"annotation": {"target": {"column_name": "picked"}}}}
    assert _dataset_line(labeled=labeled, metadata={"TargetVariable": "y_col"})["target"] == "picked"
    assert _dataset_line(labeled=None, metadata={})["target"] is None


def test_담당자는_여러_말_값을_ko_en_첫_값_순으로_읽고_이메일은_묶음_안에서_읽는다():
    contact = {"NameOfContact": {"en": "Kim", "ko": "김담당"}, "Department": {"de": "Abteilung"}, "Company": {"de": "Firma", "en": "Firm"},
               "RoleOfContactPerson": "role-code", "Email": {"EmailAddress": "a@example.com", "PublicKey": {}},
               "Phone": {"TelephoneNumber": {"en": "000"}}, "NationalCode": {"en": " "}}
    assert _dataset_line(contact_information=contact)["contact"] == {
        "NameOfContact": "김담당", "Department": "Abteilung", "Company": "Firm", "RoleOfContactPerson": "role-code", "Email": "a@example.com"}


def test_수집_조건은_묶음_안의_글까지_펴서_싣는다():
    boundary = {"DataCollectors": {"Collector": {"CollectorName": "plc", "Location": ""}}, "SyntheticData": {"en": "no"}, "Count": 3, "Empty": {}}
    body = cv.dataset_body({"dataset": _dataset(boundary_conditions=boundary), "versions": [], "pairs": [], "aas_json": None}, 10_000)
    assert body["boundary"] == {"DataCollectors / Collector / CollectorName": "plc", "SyntheticData": "no"}


def test_입력_열_이름은_columns_목록에서도_읽는다():
    assert cv.feature_names({"columns": ["a", "", 3, "b"]}) == ["a", "b"]
    assert cv.feature_names({}) == []


def test_입력_열_이름은_AAS_Dimension_설명의_앞쪽_이름으로도_읽는다():
    inputs = {"Dimension2": {"Information": "H2O2: Hydrogen peroxide"}, "Dimension10": {"Information": {"en": "TEMP"}}, "Dimension1": {"Information": "CU: Copper"}}
    assert cv.feature_names(inputs) == ["CU", "H2O2", "TEMP"]


def test_출력_설명은_언어_목록_꼴에서도_읽는다():
    assert cv.output_notes({"Dimension1": {"Result": [{"text": "A1523: Etching rate", "language": "en"}]}}) == ["A1523: Etching rate"]


def test_알고리즘은_명판에_없으면_도구별_정보의_Type_하나일_때만_읽는다():
    one = {"Type": {"en": "Tree ensembles"}, "TreeBased": {"CatBoostSpecificInformation": {"Type": {"en": "CatBoost"}}}}
    two = {"TreeBased": {"CatBoostSpecificInformation": {"Type": "CatBoost"}, "XGBoostSpecificInformation": {"Type": "XGBoost"}}}
    line = lambda **kw: cv.models_body([_model(kind_of_learning={}, first_kol={}, **kw)])["items"][0]["algorithm"]
    assert line(first_ai_type=one) == "CatBoost"
    assert line(ai_type=two) is None and line(ai_type={"Type": {"en": "Tree ensembles"}}) is None and line() is None


def test_입력_설명은_Dimension_번호_순이고_뒤_버전에_없으면_처음_버전의_것():
    inputs = {"KindOfInput": "table", "Dimension10": {"Information": "열째"}, "Dimension2": {"Information": {"en": "second"}}, "Dimension1": {"Size": "1"}}
    assert cv.models_body([_model(inputs={}, first_inputs=inputs)])["items"][0]["input_notes"] == ["second", "열째"]


def test_분할_비율은_AAS_글_그대로이고_버전_행_수는_묶인_모델_버전의_파일_요약에서도_읽는다():
    assert _dataset_line(size_information={"SplitRatio": "70:20:10"})["split_ratio"] == "70:20:10"
    assert _dataset_line(size_information={})["split_ratio"] is None
    version = {"aid_version_id": 3, "version": "1.0", "created_at": T, "size_information": {}, "metadata": {}, "file_summary": {"rows": 12}}
    body = cv.dataset_body({"dataset": _dataset(), "versions": [version], "pairs": [], "aas_json": None}, 10_000)
    assert body["versions"][0]["file_rows"] == 12


def test_모델_상세는_등록_파일의_열별_범위를_있을_때만_싣는다():
    raw = lambda details: {"model": _model(first_details=details), "versions": [], "pairs": [], "aas_json": None}
    details = {"_registry": {"dataset_file": {"column_ranges": {"feature_a": [1.0, 9.5]}}}}
    assert cv.model_body(raw(details), 10_000)["input_ranges"] == {"feature_a": [1.0, 9.5]}
    assert "input_ranges" not in cv.model_body(raw({}), 10_000)


def test_주석_파일_줄은_담긴_파일만_받기_판을_싣고_경로_글과_행은_싣지_않는다():
    # 0258: 데이터셋 · 짝 상세의 「주석 파일 (Annotation)」 줄
    sha = "a" * 64
    note = {"file": "/aasx/files/t.xlsx", "name": "t.xlsx", "format": "xlsx", "size_bytes": 900, "sha256": sha,
            "target": {"column_name": "y"}, "inputs": [{"column_name": "x"}]}
    labeled = {"_registry": {"annotation": note}}
    assert cv.annotation_file(labeled, 12) == {"name": "t.xlsx", "format": "xlsx", "size_bytes": 900, "issue": None,
                                               "download_version_id": 12}
    assert cv.annotation_file(labeled, None)["download_version_id"] is None  # 묶인 등록이 없으면 받기 없음
    missing = {"_registry": {"annotation": {"file": "/aasx/files/t.xlsx", "issue": "annotation_file_missing"}}}
    assert cv.annotation_file(missing, 12) == {"name": None, "format": None, "size_bytes": None,
                                               "issue": "annotation_file_missing", "download_version_id": None}
    bad = {"_registry": {"annotation": {**note, "sha256": "../x", "format": "exe"}}}
    assert cv.annotation_file(bad, 12)["download_version_id"] is None and cv.annotation_file(bad, 12)["format"] is None
    for empty in (None, {}, {"_registry": {}}, {"Classification": {}}):
        assert cv.annotation_file(empty, 12) is None


def test_파일_형식은_AAS_에_없으면_올린_파일을_읽은_형식을_쓴다():
    row = _dataset(metadata={"_registry": {"aas_storage": "\\\\server\\data", "dataset_file": {"format": "csv"}}})
    assert cv.dataset_item(row)["file_format"] == "csv"
    assert cv.dataset_item(_dataset(metadata={"_registry": {"aas_storage": {"Format": "parquet"}, "dataset_file": {"format": "csv"}}}))["file_format"] == "parquet"
