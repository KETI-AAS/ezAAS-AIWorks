"""판 이름 고르기 · 저장된 metadata 견주기 — DB 없이 도는 순수 함수 시험."""
from app.db import _free_label, as_stored, metadata_matches

KEY = "aiworks_train_contract"


def test_저장된_metadata_견주기는_학습_계약과_원래_이름_칸을_무시한다():
    incoming = {"Name": "n", "_registry": {"aas_storage": "s"}}
    assert metadata_matches({"Name": "n", "_registry": {"aas_storage": "s"}}, incoming)  # 옛 행 그대로
    assert metadata_matches({**incoming, KEY: {"1": {}}}, incoming)  # 계약 열쇠는 무시
    renamed = {"Name": "n", "_registry": {"aas_storage": "s", "aas_version_label": "1.0"}}
    assert metadata_matches(renamed, incoming)  # 바뀐 이름 칸은 무시
    assert not metadata_matches({"Name": "다름", "_registry": {"aas_storage": "s"}}, incoming)
    assert not metadata_matches({"Name": "n", "_registry": {"aas_storage": "t"}}, incoming)
    # 이름 칸만 있던 _registry 는 이번 값에 _registry 가 없을 때만 통째로 뺀다
    only = {"Name": "n", "_registry": {"aas_version_label": "1.0"}}
    assert metadata_matches(only, {"Name": "n"})
    assert not metadata_matches(only, {"Name": "n", "_registry": {"x": 1}})
    assert metadata_matches(only, {"Name": "n", "_registry": {}})
    # 이번 값의 튜플은 저장된 목록과 같다고 본다(jsonb 로 읽은 꼴로 맞춘 뒤 견줌)
    assert metadata_matches({"Name": "n", "cats": ["0", "1"]}, as_stored({"Name": "n", "cats": ("0", "1")}))
    assert as_stored(None) is None


def test_판_이름은_안_부딪히면_그대로_부딪히면_첫_빈_번호():
    assert _free_label(set(), "1.0") == "1.0"
    assert _free_label({"1.0"}, "1.0") == "1.0 (2)"
    assert _free_label({"1.0", "1.0 (2)", "1.0 (4)"}, "1.0") == "1.0 (3)"
    assert _free_label({"1.0 (2)"}, "1.0") == "1.0"
