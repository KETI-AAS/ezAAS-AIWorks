# 로그 꼴 · 요청 ID 그릇. 다른 서비스의 같은 파일과 같이 고친다(글자까지 같다) · 정본은 엔진 docs/로그-꼴.md.
# JSON 한 줄: ts · level · service · logger · trace_id · job · event · msg · exc (job 은 늘 "-"). 로그에 값 0.
import json
import logging
import os
import re
import sys
import traceback
from contextvars import ContextVar
from datetime import UTC, datetime

import psycopg

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_MSG_CHARS, _EXC_CHARS = 4096, 16384
_EVENT = re.compile(r"[a-z][a-z0-9_]*")
_LINE_BREAKS = {0x85: "\\u0085", 0x2028: "\\u2028", 0x2029: "\\u2029"}  # json.dumps 가 그대로 두는 줄바꿈
_TEXT = "%(asctime)s %(levelname)s [%(name)s] %(message)s"
_MARK = "_registry_log_handler"


def current_request_id() -> str:
    return request_id_var.get()


def _cut(text: str, limit: int) -> str:
    return text if len(text) <= limit else f"{text[:limit]}…(잘림 {len(text)})"


def _pg_summary(e: BaseException) -> str | None:
    """PG 가 보낸 오류의 글은 제약 위반의 행 · 형 변환 값을 실을 수 있다. 종류 · SQLSTATE · 제약 · 표 · 칸 이름만 남긴다."""
    if not isinstance(e, psycopg.Error) or e.sqlstate is None:
        return None
    d = e.diag
    names = " ".join(f"{k}={v}" for k, v in (("constraint", d.constraint_name), ("table", d.table_name),
                                             ("column", d.column_name)) if v)
    return f"sqlstate={e.sqlstate}{' ' + names if names else ''} - PG 의 글은 값을 실을 수 있어 뺐다"


class _Fmt(logging.Formatter):
    def formatException(self, ei) -> str:
        chain: list[BaseException] = []
        e = ei[1]
        while e is not None and all(e is not c for c in chain):
            chain.append(e)
            e = e.__cause__ or (None if e.__suppress_context__ else e.__context__)
        out: list[str] = []
        for e in reversed(chain):
            if e.__traceback__ is not None:
                out += ["Traceback (most recent call last):\n", *traceback.format_tb(e.__traceback__)]
            summary = _pg_summary(e)
            out += [f"{type(e).__module__}.{type(e).__qualname__}: {summary}\n"] if summary else \
                traceback.format_exception_only(type(e), e)
        return "".join(out).rstrip("\n")

    def format(self, record: logging.LogRecord) -> str:
        if isinstance(record.args, tuple):
            record.args = tuple(f"{type(a).__name__}: {_pg_summary(a)}" if _pg_summary(a) else a for a in record.args)
        record.exc_text = None  # 다른 처리기가 만든 값 든 글은 쓰지 않는다
        return super().format(record)


class _JsonFormatter(_Fmt):
    def __init__(self, service: str) -> None:
        super().__init__()
        self._service = service

    def format(self, record: logging.LogRecord) -> str:
        super().format(record)  # 인자 거르기 · exc_text 비우기 (결과 글은 쓰지 않는다)
        message = record.getMessage()
        words = message.split(maxsplit=1)
        stamp = datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds")
        fields = {
            "ts": stamp.replace("+00:00", "Z"), "level": record.levelname, "service": self._service,
            "logger": record.name, "trace_id": request_id_var.get(), "job": "-",
            "event": words[0] if words and _EVENT.fullmatch(words[0]) else "-", "msg": _cut(message, _MSG_CHARS),
        }
        parts = []
        if record.exc_info and record.exc_info[0] is not None:
            parts.append(self.formatException(record.exc_info))
        if record.stack_info:
            parts.append(self.formatStack(record.stack_info))
        if parts:
            fields["exc"] = _cut("\n".join(parts), _EXC_CHARS)
        return json.dumps(fields, ensure_ascii=False, separators=(",", ":")).translate(_LINE_BREAKS)


class _StdoutHandler(logging.StreamHandler):
    def __init__(self) -> None:
        logging.Handler.__init__(self)

    @property
    def stream(self):  # 지금의 sys.stdout (시험이 바꿔 끼워도 닫힌 파일에 쓰지 않는다)
        return sys.stdout


class _AccessFilter(logging.Filter):
    """uvicorn.access 줄: 경로의 질의 문자열(?뒤)을 지우고, /health 의 성공(2xx)은 뺀다. 인자 꼴이 다르면 그대로 둔다."""

    def filter(self, record: logging.LogRecord) -> bool:
        a = record.args
        if not (isinstance(a, tuple) and len(a) == 5 and isinstance(a[2], str) and isinstance(a[4], int)):
            return True
        path = a[2].split("?", 1)[0]
        record.args = (*a[:2], path, *a[3:])
        return not (path == "/health" and 200 <= a[4] < 300)


def setup_logging(service: str) -> None:
    """앱 import 때 한 번(여러 번 불러도 겹치지 않는다). uvicorn 은 앱을 import 하기 전에 자기 설정을 걸므로 여기가 나중이다."""
    log_format = os.environ.get("REGISTRY_LOG_FORMAT", "").strip().lower() or "json"
    level = os.environ.get("REGISTRY_LOG_LEVEL", "").strip().upper() or "INFO"
    try:  # 한글 윈도 콘솔(cp949)이 못 쓰는 글자가 와도 줄을 잃지 않는다
        sys.stdout.reconfigure(errors="backslashreplace")
    except (AttributeError, ValueError):
        pass
    handler = _StdoutHandler()
    handler.setFormatter(_Fmt(_TEXT) if log_format == "text" else _JsonFormatter(service))
    setattr(handler, _MARK, True)
    root = logging.getLogger()
    for h in [h for h in root.handlers if getattr(h, _MARK, False)]:
        root.removeHandler(h)
    root.addHandler(handler)
    root.setLevel(level if level in logging.getLevelNamesMapping() else "INFO")
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):  # uvicorn 이 단 처리기를 걷고 루트로 흘린다
        lg = logging.getLogger(name)
        lg.handlers.clear()
        lg.propagate = True
    access = logging.getLogger("uvicorn.access")
    for f in [f for f in access.filters if isinstance(f, _AccessFilter)]:
        access.removeFilter(f)
    access.addFilter(_AccessFilter())
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)
