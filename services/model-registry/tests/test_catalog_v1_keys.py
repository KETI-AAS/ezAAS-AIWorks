# v1 화면 상세가 읽는 열쇠(0270): 명판 칸(학습 방식 · 입력 꼴 · 입출력 칸 · 하이퍼파라미터 · 모델 묶음 자리) · 데이터셋 칸
# (분할 · 입력 열 · 수집 기간 · 저장 경로 · 수집기 · 환경 조건 · 합성 · 라벨 설명) · 고친 도구를 앞세우기. 합성 머리 · 합성 값만 쓴다.
from tests.test_catalog import _dataset, _model

from app import catalog_view as cv

NAMEPLATE_INPUTS = {
    "KindOfInput": "Tabular data",
    "Dimension2": {"Size": "1", "Information": "col_b: second synthetic column"},
    "Dimension1": {"Size": "1", "Information": "col_a: first synthetic column"},
    "Dimension10": {"Size": "4", "Information": "plain name without colon"},
    "Dimension3": {"Size": "1", "Information": {"en": " "}},  # 글 없는 칸은 뺀다
    "Preprocessing": None,
}
AI_TYPE = {
    "Hyperparameter": {"Hyperparameter": "iterations=10, learning_rate=0.5"},
    "TreeBased": {"SomeToolSpecificInformation": {
        "Hyperparameter": {"Depth": "5", "Seed": "42", "Empty": None, "Note": {"en": ""}},
        "TransferLearning": {"Name": None},
    }},
}


def _item(**kw):
    return cv.models_body([_model(**kw)])["items"][0]


def test_입력_칸은_Dimension_번호_순이고_이름_콜론_설명을_가른다():
    item = _item(inputs=NAMEPLATE_INPUTS)
    assert item["input_kind"] == "Tabular data"
    assert item["input_fields"] == [
        {"name": "col_a", "description": "first synthetic column", "size": "1"},
        {"name": "col_b", "description": "second synthetic column", "size": "1"},
        {"name": "plain name without colon", "description": None, "size": "4"},
    ]


def test_출력_칸은_Result_여러_말_값에서_읽고_마지막_판에_없으면_첫_판의_것():
    first = {"Dimension1": {"Size": "1", "Result": {"en": "y_col: synthetic target", "ko": ""}}}
    assert _item(outputs={}, first_outputs=first)["output_fields"] == [{"name": "y_col", "description": "synthetic target", "size": "1"}]
    assert _item(outputs={}, first_outputs=None)["output_fields"] == []


def test_하이퍼파라미터는_도구별_묶음을_먼저_쓰고_없으면_맨_위_글을_가른다():
    assert _item(ai_type=AI_TYPE)["hyperparameters"] == [{"name": "Depth", "value": "5"}, {"name": "Seed", "value": "42"}]
    general_only = {"Hyperparameter": {"Hyperparameter": "iterations=10, learning_rate=0.5, broken"}}
    assert _item(ai_type=general_only)["hyperparameters"] == [{"name": "iterations", "value": "10"}, {"name": "learning_rate", "value": "0.5"}]
    assert _item(ai_type=None, first_ai_type=general_only)["hyperparameters"][0] == {"name": "iterations", "value": "10"}
    assert _item(ai_type={})["hyperparameters"] == []


def test_학습_방식은_여러_말_값이나_묶음의_Type_이고_비면_None():
    assert _item(kind_of_learning={"en": "Supervised"})["learning_kind"] == "Supervised"
    assert _item(kind_of_learning={"Type": {"en": "Supervised"}})["learning_kind"] == "Supervised"
    assert _item(kind_of_learning={"en": "", "ko": ""}, first_kol={})["learning_kind"] is None


def test_모델_묶음_자리는_버킷과_열쇠가_있을_때만():
    row = {"model_bucket": "bkt", "model_key": "sha256/ab", "model_file_name": "m.zip", "model_file_size": 12}
    assert _item(**row)["model_file"] == {"bucket": "bkt", "key": "sha256/ab", "file_name": "m.zip", "size_bytes": 12}
    assert _item()["model_file"] is None
    assert _item(model_bucket="bkt", model_key=None)["model_file"] is None


def _fixed(value="tool_b", aas_value="Tool A 1.0"):
    return {"_registry": {"overrides": {"ai_framework": {"source": "user", "value": value, "aas_value": aas_value}}}}


def test_사람이_고친_도구가_AAS_값보다_앞이다_목록과_상세가_같다():
    kw = {"details": {"AIFramework": "Tool A 1.0"}, "first_details": {"AIFramework": "Tool A 1.0", **_fixed()}}
    assert _item(**kw)["framework"] == "tool_b"
    body = cv.model_body({"model": _model(**kw), "versions": [], "pairs": [], "aas_json": None}, 10_000)
    assert body["framework"] == "tool_b" and body["overrides"]["ai_framework"]["aas_value"] == "Tool A 1.0"


def test_뒤_판이_자기_도구를_적었으면_고친_값을_덧씌우지_않는다():
    kw = {"details": {"AIFramework": "Tool C 2.0"}, "first_details": {"AIFramework": "Tool A 1.0", **_fixed()}}
    assert _item(**kw)["framework"] == "Tool C 2.0"
    # 뒤 판에 도구 칸이 없으면(학습으로 늘어난 판) 고친 값
    assert _item(details={}, kind_of_learning={}, first_details={"AIFramework": "Tool A 1.0", **_fixed()})["framework"] == "tool_b"


def test_고친_값이_없거나_빈_글이면_AAS_값():
    assert _item(details={"AIFramework": "Tool A 1.0"}, first_details={})["framework"] == "Tool A 1.0"
    assert _item(details={"AIFramework": "Tool A 1.0"}, first_details=_fixed(value=" "))["framework"] == "Tool A 1.0"


# 0284: 엔진이 마지막 판의 모델 파일에서 읽은 도구(model_file_spec.framework_detected)가 명판 값보다 앞이다
def _fw(item):
    return {k: item[k] for k in ("framework", "framework_source", "framework_file", "framework_file_checked", "framework_declared",
                                 "framework_declared_source")}


def test_파일에서_읽은_도구가_AAS_값보다_앞이고_AAS_값은_따로_싣는다():
    kw = {"details": {"AIFramework": "Tool A 1.0"}, "kind_of_learning": {}, "first_details": {}}
    assert _fw(_item(**kw, file_framework="catboost", file_checked=True)) == {
        "framework": "catboost", "framework_source": "file", "framework_file": "catboost", "framework_file_checked": True,
        "framework_declared": "Tool A 1.0", "framework_declared_source": "aas"}


def test_파일_도구가_명판과_같아도_칸은_같은_꼴이다():
    item = _item(details={"AIFramework": "CatBoost 1.2"}, kind_of_learning={}, first_details={}, file_framework="catboost", file_checked=True)
    assert item["framework"] == "catboost" and item["framework_declared"] == "CatBoost 1.2"


def test_파일_꼴로_모르면_NULL_이고_명판_값을_쓴다_확인은_했다():
    item = _item(details={"AIFramework": "Tool A 1.0"}, kind_of_learning={}, first_details={}, file_framework=None, file_checked=True)
    assert _fw(item) == {"framework": "Tool A 1.0", "framework_source": "aas", "framework_file": None, "framework_file_checked": True,
                         "framework_declared": "Tool A 1.0", "framework_declared_source": "aas"}


def test_파일_줄이_없으면_확인_전이고_명판_값이다():
    item = _item(details={"AIFramework": "Tool A 1.0"}, kind_of_learning={}, first_details={})  # 준비 전 · 실패 · 확인 필요
    assert item["framework"] == "Tool A 1.0" and item["framework_file"] is None and item["framework_file_checked"] is False
    empty = _item(details={}, kind_of_learning={}, first_details={}, file_framework="", file_checked=True)
    assert empty["framework"] is None and empty["framework_file"] is None and empty["framework_declared_source"] is None


def test_옛_판의_사람_고침은_명판_쪽_값이고_파일을_이기지_않는다():
    kw = {"details": {"AIFramework": "Tool A 1.0"}, "first_details": {"AIFramework": "Tool A 1.0", **_fixed()}}
    item = _item(**kw, file_framework="catboost", file_checked=True)
    assert item["framework"] == "catboost" and item["framework_declared"] == "tool_b" and item["framework_declared_source"] == "override"


SIZE = {"CompleteSize": "1000", "TrainSize": "700", "ValSize": "200", "TestSize": "100", "SplitRatio": "70:20:10"}
META = {"FileType": "CSV", "AdditionalInformation": {"TargetVariable": "y_col", "InputFeatures": "col_a, col_b ,col_c",
                                                     "CollectionPeriod": "2020-01-01 to 2020-12-31"},
        "_registry": {"aas_storage": " \\\\server\\synthetic\\dataset "}}
BOUNDARY = {
    "DataCollectors": {"Collector": {"CollectorName": "synthetic-db", "CollectorType": "Sensor", "Location": "", "Extra": {"x": "y"}}},
    "EnviromentConditions": {"IndustryDomain": "Synthetic domain", "ProcessType": "Synthetic process", "AdditionalCondition": {}},
    "SyntheticData": {"en": "Real"},
}
LABELED = {"Regression": {"labeledescription": {"en": "synthetic label note"}, "AnnotationFile": "/aasx/files/x.xlsx"}}


def _ds(**kw):
    return cv.datasets_body([_dataset(**kw)])["items"][0]


def test_데이터셋_AAS_칸을_v1_이름으로_싣는다():
    d = _ds(size_information=SIZE, metadata=META, boundary_conditions=BOUNDARY, labeled=LABELED)
    assert d["records"] == 1000
    assert d["split"] == {"ratio": [70.0, 20.0, 10.0], "train": 700, "val": 200, "test": 100}
    assert d["feature_columns"] == ["col_a", "col_b", "col_c"]
    assert d["collection_period"] == "2020-01-01 to 2020-12-31"
    assert d["storage_path"] == "\\\\server\\synthetic\\dataset"
    assert d["collector"] == {"CollectorName": "synthetic-db", "CollectorType": "Sensor"}
    assert d["environment_conditions"] == {"IndustryDomain": "Synthetic domain", "ProcessType": "Synthetic process"}
    assert d["synthetic"] == "Real" and d["label_description"] == "synthetic label note"


def test_데이터셋_AAS_칸이_없으면_비운다_까닭_글을_값에_넣지_않는다():
    d = _ds(size_information={}, metadata={}, boundary_conditions=None, labeled=None)
    assert d["split"] is None and d["feature_columns"] == [] and d["collection_period"] is None and d["storage_path"] is None
    assert d["collector"] == {} and d["environment_conditions"] == {} and d["synthetic"] is None and d["label_description"] is None
    assert d["records"] is None


def test_건수는_NumberOfRecords_가_먼저고_분할_비율은_숫자_셋일_때만():
    assert _ds(size_information={"NumberOfRecords": "5", "CompleteSize": "9"})["records"] == 5
    assert cv.split_of({"SplitRatio": "70:30"}) is None
    assert cv.split_of({"SplitRatio": "0.7/0.2/0.1"})["ratio"] == [0.7, 0.2, 0.1]
    assert cv.split_of({"TrainSize": "8"}) == {"ratio": None, "train": 8, "val": None, "test": None}


def test_수집기가_DataCollectors_바로_아래_글이면_그것을_읽는다():
    assert _ds(boundary_conditions={"DataCollectors": {"CollectorName": "direct"}})["collector"] == {"CollectorName": "direct"}


# 학습 판: 맞대는 값은 처음 등록한 판의 AAS 글, 학습이 적은 값은 출처 「train」 으로 따로(a8 12-10)
TRAINED = {"details": {"train_run_id": 50}, "kind_of_learning": {"Library": "catboost 1.2.10"},
           "first_details": {"AIFramework": "Tool A 1.0"}, "first_kol": {}, "latest_trained": True}


def test_학습_판이면_파일_값을_첫_판_AAS_글과_맞댄다():
    assert _fw(_item(**TRAINED, file_framework="catboost", file_checked=True)) == {
        "framework": "catboost", "framework_source": "file", "framework_file": "catboost", "framework_file_checked": True,
        "framework_declared": "Tool A 1.0", "framework_declared_source": "aas"}


def test_준비_전_학습_판은_학습이_적은_값을_보이고_AAS_라_하지_않는다():
    item = _item(**TRAINED)
    assert (item["framework"], item["framework_source"], item["framework_file_checked"]) == ("catboost", "train", False)
    assert (item["framework_declared"], item["framework_declared_source"]) == ("Tool A 1.0", "aas")


def test_학습_판이_아니면_마지막_판의_도구_칸이_AAS_글이다():
    item = _item(**{**TRAINED, "latest_trained": False})
    assert (item["framework"], item["framework_source"], item["framework_declared"]) == ("catboost", "aas", "catboost")


def _vis(model=None, card=None):
    """모델 첫 판 details 중 공개 범위 두 칸(db_catalog._VISIBILITY_OF 꼴)."""
    reg = {"visibility": {"value": model} if model is not None else None, "dataset_card": {"visibility": card} if card is not None else None}
    return {"_registry": reg}


def test_모델_목록_줄은_첫_판의_공개_범위를_싣고_없거나_낱말_밖이면_None이다():
    assert _item(first_details=_vis(model="private"))["visibility"] == "private"
    assert _item(first_details=_vis(model="public"))["visibility"] == "public"
    assert _item(first_details=None)["visibility"] is None  # 옛 등록 — 기록 없음
    assert _item(first_details=_vis(model="internal"))["visibility"] is None
    assert _item(first_details=_vis(model="private", card="public"))["visibility"] == "private"  # 모델은 데이터셋 카드를 보지 않는다


def test_데이터셋_목록_줄은_받기_등록의_값이고_카드가_없으면_그_등록의_모델_값이다():
    assert _ds(bound_first_details=_vis(model="public", card="private"))["visibility"] == "private"
    assert _ds(bound_first_details=_vis(model="private"))["visibility"] == "private"  # 받기와 같은 물려받기
    assert _ds(bound_first_details=_vis(card="internal"))["visibility"] is None
    assert _ds()["visibility"] is None  # 묶인 등록이 없으면 기록 없음


def test_목록_표시와_받기가_같은_함수로_값을_가른다():
    from app import download
    assert download.effective_visibility is cv.effective_visibility


def test_등록마다_받기_값이_다르면_참이고_기록_없음도_한_값으로_센다():
    assert cv.visibility_differs([_vis(model="public"), _vis(model="public", card="public")]) is False
    assert cv.visibility_differs([_vis(model="public"), _vis(card="private")]) is True
    assert cv.visibility_differs([_vis(model="public"), _vis()]) is True
    assert cv.visibility_differs([]) is False and cv.visibility_differs(None) is False
