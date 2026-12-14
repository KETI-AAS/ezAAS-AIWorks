# 바탕 모델 계보 한 줄(0259)의 갈래 — 순수 함수 ancestry_item · base_model_of. 거슬러 세기 SQL 은 pg 표시 시험(test_catalog_db.py)이 본다.
from app import catalog_view as cv

QWEN = {"TransferLearning": {"Name": "Qwen2.5-7B", "TimeStamp": "2025-09-19", "Weights": ""}}
TRAINED = {"TransferLearning": {"AIModelNameplate": "urn:aiworks:model-version:7"}}


def _row(**kw):
    base = {"ai_model_version_id": 31, "generation": 1, "own_ai_type": {}, "parent_id": None, "parent_name": None,
            "root_id": 31, "root_name": "A", "root_found": True, "root_ai_type": {}, "root_trained": False, "root_base_id": None}
    return {**base, **kw}


def test_계보_갈래_세대_바로_위_맨_처음_바탕_모델_처음부터_끊김():
    # 등록한 판(뿌리) · 바탕 모델 이름 있음
    a = cv.ancestry_item(_row(own_ai_type=QWEN, root_ai_type=QWEN))
    assert a == {"ai_model_version_id": 31, "generation": 1, "parent": None, "root": {"ai_model_version_id": 31, "model_name": "A"},
                 "base_model": {"name": "Qwen2.5-7B", "timestamp": "2025-09-19"}, "from_scratch": False, "broken": False}
    # 이름 없음(AAS 빔) — 「처음부터 학습」 이라고 하지 않는다
    plain = cv.ancestry_item(_row(own_ai_type={"TransferLearning": {"Name": "", "TimeStamp": ""}}))
    assert plain["base_model"] is None and plain["from_scratch"] is False and plain["broken"] is False
    # 엔진이 위 판 없이 처음부터 학습한 판(학습 기록은 있고 위 칸이 빔)
    assert cv.ancestry_item(_row(root_trained=True))["from_scratch"] is True
    # 두 번 학습한 C: 바로 위 B · 맨 처음 A · 바탕 모델은 맨 처음 판의 것을 이어 받는다
    c = cv.ancestry_item(_row(generation=3, own_ai_type=TRAINED, parent_id=12, parent_name="B", root_id=7, root_ai_type=QWEN))
    assert (c["parent"], c["root"], c["base_model"]["name"], c["from_scratch"], c["broken"]) == (
        {"ai_model_version_id": 12, "model_name": "B"}, {"ai_model_version_id": 7, "model_name": "A"}, "Qwen2.5-7B", False, False)
    # 처음부터 학습한 뿌리의 자손은 「처음부터」 를 물려받지 않는다
    assert cv.ancestry_item(_row(generation=2, parent_id=7, root_id=7, root_trained=True))["from_scratch"] is False
    # 판 자신의 이름이 뿌리보다 먼저
    own = {"TransferLearning": {"Name": {"en": "Llama-3-8B"}}}
    assert cv.ancestry_item(_row(generation=2, own_ai_type=own, parent_id=7, root_id=7, root_ai_type=QWEN))["base_model"]["name"] == "Llama-3-8B"
    # 중간 모델이 지워짐: 이름만 빈다 · 세대는 그대로
    gone = cv.ancestry_item(_row(generation=2, parent_id=12, parent_name=None, root_id=12, root_name=None))
    assert gone["parent"] == {"ai_model_version_id": 12, "model_name": None} and gone["broken"] is False
    # 끊김 셋: 고리 · 50 단(맨 위가 학습 결과인데 위 칸이 남음) · 맨 위 판 행 없음 · 학습 기록이 지워졌는데 명판은 위 판을 적음
    assert cv.ancestry_item(_row(generation=50, root_trained=True, root_base_id=3))["broken"] is True
    assert cv.ancestry_item(_row(generation=2, root_found=False, root_name=None))["broken"] is True
    unlinked = cv.ancestry_item(_row(own_ai_type=TRAINED, root_ai_type=TRAINED))
    assert unlinked["broken"] is True and unlinked["from_scratch"] is False


def test_바탕_모델_이름은_어느_깊이든_하나일_때만():
    nested = {"LLMSpecificInformation": {"TransferLearning": {"Name": "Qwen2.5-7B"}}, "TransferLearning": {"Name": " "}}
    assert cv.base_model_of(nested) == {"name": "Qwen2.5-7B", "timestamp": None}
    two = {"A": {"TransferLearning": {"Name": "Qwen"}}, "B": {"TransferLearning": {"Name": "Llama"}}}
    assert cv.base_model_of(two) is None
    assert cv.base_model_of(None) is None and cv.base_model_of({"TransferLearning": []}) is None


def test_답한_이름과_없음_뿌리의_자손():
    said = {"value": "바탕 모델 가", "source": "screen"}
    none = {"value": None, "source": "none"}
    # 사람이 답한 이름 — 뿌리 자신과 자손
    assert cv.ancestry_item(_row(own_answer=said, root_answer=said))["base_model"] == {"name": "바탕 모델 가", "timestamp": None}
    child = cv.ancestry_item(_row(generation=2, parent_id=7, root_id=7, root_answer=said))
    assert child["base_model"]["name"] == "바탕 모델 가" and "root_from_scratch" not in child
    # 「없음」 뿌리 자신만 처음부터 학습
    root = cv.ancestry_item(_row(own_answer=none, root_answer=none))
    assert (root["from_scratch"], root["base_model"]) == (True, None) and "root_from_scratch" not in root
    # 「없음」 뿌리의 자손: 바탕은 그 뿌리 모델 — 자손 명판에 뿌리 이름이 적혀 있어도 이름 칸은 비운다
    written = {"TransferLearning": {"Name": "A", "AIModelNameplate": "urn:aiworks:model-version:7"}}
    c = cv.ancestry_item(_row(generation=3, own_ai_type=written, parent_id=12, root_id=7, root_answer=none))
    assert (c["root_from_scratch"], c["from_scratch"], c["base_model"]) == (True, False, None)
    # 위 판 없이 학습한 뿌리의 자손도 같다 · 뿌리 행이 없으면 말하지 않는다
    assert cv.ancestry_item(_row(generation=2, parent_id=7, root_id=7, root_trained=True))["root_from_scratch"] is True
    assert "root_from_scratch" not in cv.ancestry_item(_row(generation=2, root_found=False, root_answer=none))
