# 등록 실패는 이 예외 하나로 올린다. main 이 응답으로 바꾼다. 코드는 registration.<무엇>.
# reason 은 까닭 낱말(예: below_threshold)이 있을 때만 응답 오류 몸통에 실린다.
class RegistrationError(Exception):
    def __init__(self, status: int, code: str, message: str, retryable: bool = False, reason: str | None = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retryable = retryable
        self.reason = reason
