# 바탕 모델 답(0259) — 머리글 검사 · AAS 이름이 이김 · 저장 꼴. 순수 함수만.
from urllib.parse import quote

import pytest

from app import base_model as bm
from app.errors import RegistrationError


def test_머리글은_이름이나_없음이고_제어_문자와_긴_글은_400():
    assert bm.parse_header(None) is None and bm.parse_header(quote("   ")) is None
    assert bm.parse_header(quote("  바탕 모델 가 ")) == "바탕 모델 가"
    assert bm.parse_header(bm.NONE_VALUE) == "__none__"
    assert bm.parse_header("a" * 200) == "a" * 200
    for bad in (quote("가\n나"), quote("가\x00"), "%0Aabc", quote("abc\x7f"), "a" * 201):
        with pytest.raises(RegistrationError) as caught:
            bm.parse_header(bad)
        assert caught.value.status == 400 and "abc" not in caught.value.message


def test_답은_AAS_에_이름이_없을_때만_적고_있던_registry_칸은_남긴다():
    empty = {"ai_type_specific_information": {"TransferLearning": {"Name": ""}}, "details": {"_registry": {"visibility": {"value": "private"}}}}
    saved = bm.with_answer(empty, "바탕 모델 가")["details"]["_registry"]
    assert saved == {"visibility": {"value": "private"}, "base_model": {"value": "바탕 모델 가", "source": "screen"}}
    assert bm.with_answer(empty, bm.NONE_VALUE)["details"]["_registry"]["base_model"] == {"value": None, "source": "none"}
    assert bm.with_answer(empty, None) is empty
    named = {"ai_type_specific_information": {"TransferLearning": {"Name": "Qwen2.5-7B"}}, "details": {}}
    assert bm.with_answer(named, "다른 이름") is named and bm.with_answer(named, bm.NONE_VALUE) is named
    assert "base_model" not in empty["details"]["_registry"]  # 받은 사전은 고치지 않는다
