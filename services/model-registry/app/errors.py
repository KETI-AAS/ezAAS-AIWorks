# 등록 실패는 이 예외 하나로 올린다. main 이 응답으로 바꾼다. 코드는 registration.<무엇>.
class RegistrationError(Exception):
    def __init__(self, status: int, code: str, message: str, retryable: bool = False):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retryable = retryable
