# 「다른 모델로 잠김」 규칙(registry 0277). 화면 lib/register/conflict-candidates.test.ts 와 같은 사례 표(contracts/other-model-lock-cases.json)를 읽는다 — 사례 이름이 같다.
import json
from pathlib import Path

import pytest

from app.other_model_lock import locked_by_other_model

CASES = json.loads((Path(__file__).resolve().parents[3] / "contracts" / "other-model-lock-cases.json").read_text(encoding="utf-8"))["cases"]


def test_사례_표가_양쪽_시험의_약속을_담고_있다():
    names = [c["name"] for c in CASES]
    assert len(names) == len(set(names)) >= 10
    assert {c["locked"] for c in CASES} == {True, False}


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_사례_표(case):
    assert locked_by_other_model(case["conflicts"], case["saved_outputs"]) is case["locked"]


@pytest.mark.parametrize("conflicts", ["x", 3, [], [{"file_extension": {}}]])
def test_사전이_아닌_어긋남은_잠김이_아니다(conflicts):
    assert locked_by_other_model(conflicts) is False
