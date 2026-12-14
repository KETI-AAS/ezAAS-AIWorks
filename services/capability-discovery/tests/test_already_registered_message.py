"""같은 AAS 의 같은 판 다시 등록 409 글(0283) — DB 없이 도는 글 시험. 끝맺음 · 갈 곳 · 누가 하는지가 한 글에 들어 있다."""
from app.db import AAS_ALREADY_REGISTERED_MESSAGE as MSG


def test_글은_무슨_일인지와_어디서_누가_무엇을_하면_되는지를_끝맺어_말한다():
    assert MSG.startswith("같은 AAS 의 같은 판이 이미 등록돼 있습니다")
    assert "Admin 화면" in MSG and "지운 뒤 다시 등록" in MSG  # 갈 곳 · 할 일
    assert "관리자만" in MSG  # 누구에게 가야 하는지
    assert MSG.endswith(")") and not MSG.endswith("있다")  # 끝맺음 없이 끊기지 않는다
    assert "\n" not in MSG
