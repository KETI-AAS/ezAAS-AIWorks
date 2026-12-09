# 「올린 파일이 이 AAS 의 모델이 아닌 것 같아 잠긴 판」 인가(registry 0277). 순수 함수 — DB · 엔진을 모른다.
# 같은 규칙이 화면에도 있다: frontend/lib/register/conflict-candidates.ts 의 otherModelReason(101줄 근처, 0277 때 49a36bf 기준). 둘이 어긋나면 화면은 「다시 등록」 을 권하는데 서비스는 409 를 낸다.
# 규칙을 바꾸면 contracts/other-model-lock-cases.json(두 시험이 같은 표를 읽는다)과 화면 함수를 같이 고친다.
# 입력은 엔진 serving_spec.source_conflict(= 화면의 readiness.conflicts). 두 가지만 센다:
#   ① file_extension 사전이 있다(AAS 파일 형식 ≠ 올린 파일 확장자 — 0274 뒤 엔진은 알림으로 옮겨 지금은 잘 나오지 않는다)
#   ② output_names 의 declared · answer_keys 가 둘 다 있는데 겹치는 이름이 하나도 없다. 단, 사람이 고쳐 저장한 출력 칸이 declared 와 같은 이름 목록이면 세지 않는다
# 도구 이름(ai_framework)만 다른 것은 잠금이 아니다 — 고쳐 저장하면 지나가는 길이다(0197).
from typing import Any


def _names(value: Any) -> list[str]:
    return [x for x in value if isinstance(x, str) and x] if isinstance(value, list) else []


def _fixed_outputs(saved_outputs: Any, declared: list[str]) -> bool:
    """사람이 고쳐 저장한 출력 칸이 이 목록 그대로인가(이름만 맞댄다)."""
    if not isinstance(saved_outputs, list) or not declared:
        return False
    mine = [(v.get("name") if isinstance(v, dict) else v) for v in saved_outputs]
    mine = [m if isinstance(m, str) else "" for m in mine]
    return mine == declared


def locked_by_other_model(conflicts: Any, saved_outputs: Any = None) -> bool:
    if not isinstance(conflicts, dict):
        return False
    if isinstance(conflicts.get("file_extension"), dict):
        return True
    out = conflicts.get("output_names")
    if isinstance(out, dict):
        declared, keys = _names(out.get("declared")), _names(out.get("answer_keys"))
        if declared and keys and not any(n in keys for n in declared) and not _fixed_outputs(saved_outputs, declared):
            return True
    return False
