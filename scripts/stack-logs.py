#!/usr/bin/env python3
"""로컬 스택 로그 보기 — scripts/local-stack.sh logs 가 부른다.

여러 서비스 로그(.local/logs/<이름>.log)를 한 화면에 시간순으로 모아 보여 준다.
- 줄 앞에 서비스 이름을 색으로 붙인다.
- DeployEngine · front 의 JSON 줄은 「시각 레벨 내용」으로 편다(요청 번호 trace_id 가 있으면 끝에 붙인다).
- 기본으로 성공한 GET 조회 줄(화면이 몇 초마다 묻는 것)은 숨긴다. --all 이면 다 보인다.

쓰임: stack-logs.py <로그폴더> [-n 줄수] [-f] [--all] [--errors] [--trace 번호] 이름...
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path

COLORS = {
    "registry": "35", "dataset": "36", "preprocessing": "33", "front": "34",
    "deploy-api": "32", "deploy-worker": "92", "deploy-train": "96",
    "deploy-control": "94", "deploy-agent": "93",
}
LEVEL_COLOR = {"WARNING": "33", "ERROR": "31", "CRITICAL": "31"}
# 성공한 GET 접근 줄: uvicorn(`"GET /x HTTP/1.1" 200`), Next(` GET /x 200 in 12ms`)
OK_GET = [
    re.compile(r'"GET [^"]*" [23]\d\d'),
    re.compile(r"^\s*GET \S+ [23]\d\d in "),
]
TS_TEXT = re.compile(r"^(\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d)")
COLOR = sys.stdout.isatty() and not os.environ.get("NO_COLOR")


def paint(code: str, s: str) -> str:
    return f"\033[{code}m{s}\033[0m" if COLOR else s


def local_ts(ts: str) -> str:
    """DeployEngine · front 의 JSON 시각은 UTC(…Z)다. 텍스트 로그(RegistryEngine 등)는 이 컴퓨터 시각이라
    섞어 정렬하려면 같은 시각대로 맞춘다."""
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone().strftime("%Y-%m-%dT%H:%M:%S.%f")
    except ValueError:
        return ts


def shape(name: str, raw: str) -> tuple[str, str, str, str] | None:
    """한 줄 → (정렬 열쇠, 레벨, 보일 글, trace_id). 숨길 줄이면 None 은 부르는 쪽이 정한다."""
    raw = raw.rstrip("\n")
    if not raw.strip():
        return None
    if raw.startswith("{"):
        try:
            d = json.loads(raw)
        except ValueError:
            d = None
        if isinstance(d, dict) and "msg" in d:
            ts = local_ts(str(d.get("ts", "")))
            level = str(d.get("level", "INFO"))
            msg = str(d.get("msg", "")).rstrip()
            if d.get("exc"):
                msg += "\n" + str(d["exc"]).rstrip()
            trace = str(d.get("trace_id") or "")
            return ts, level, msg, "" if trace == "-" else trace
    m = TS_TEXT.match(raw)
    level = next((lv for lv in ("CRITICAL", "ERROR", "WARNING") if lv in raw[:60]), "INFO")
    if "Traceback" in raw:
        level = "ERROR"
    return (m.group(1).replace(" ", "T") if m else ""), level, raw, ""


def hidden(level: str, text: str, args) -> bool:
    if args.trace:
        return False
    if args.errors:
        return level not in LEVEL_COLOR
    if args.all:
        return False
    if any(p.search(text) for p in OK_GET):
        return True
    # front 중계의 성공 줄(proxy_done … status=2xx) — 같은 요청이 Next 접근 줄에 방식과 함께 한 번 더 찍힌다. 실패만 남긴다
    if "proxy_done" in text and re.search(r"status=[23]\d\d", text):
        return True
    return False


def emit(name: str, item, args) -> None:
    ts, level, text, trace = item
    if args.trace and args.trace not in trace and args.trace not in text:
        return
    if hidden(level, text, args):
        return
    clock = ts[11:19] if len(ts) >= 19 else " " * 8
    tag = paint(COLORS.get(name, "37"), f"{name:<14}")
    lv = paint(LEVEL_COLOR[level], level[:4]) + " " if level in LEVEL_COLOR else ""
    tail = paint("90", f"  [{trace[:8]}]") if trace else ""
    first, *rest = text.split("\n")
    print(f"{paint('90', clock)} {tag} {lv}{first}{tail}")
    for line in rest:
        print(f"{' ' * 24}{line}")


def read_tail(path: Path, n: int) -> list[str]:
    if not path.exists():
        return []
    with path.open("rb") as f:
        f.seek(0, 2)
        size = f.tell()
        block = min(size, max(65536, n * 2000))
        f.seek(size - block)
        data = f.read().decode("utf-8", "replace")
    lines = data.splitlines()
    return lines[1:] if block < size else lines  # 잘린 첫 줄은 버린다


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("logdir")
    ap.add_argument("names", nargs="+")
    ap.add_argument("-n", type=int, default=60, help="서비스마다 읽어 올 마지막 줄 수(숨기기 전)")
    ap.add_argument("-f", "--follow", action="store_true")
    ap.add_argument("--all", action="store_true", help="성공한 GET 조회 줄도 보인다")
    ap.add_argument("--errors", action="store_true", help="WARNING · ERROR 만")
    ap.add_argument("--trace", help="요청 번호(trace_id) 앞부분 — 그 요청이 지나간 줄만")
    args = ap.parse_args()
    logdir = Path(args.logdir)

    # 처음 보일 줄: 서비스마다 끝 n 줄을 읽어 시간순으로 섞는다(시각 없는 줄은 앞줄 시각을 따른다)
    merged = []
    for name in args.names:
        last = ""
        for i, raw in enumerate(read_tail(logdir / f"{name}.log", args.n * (20 if args.trace else 1))):
            item = shape(name, raw)
            if item is None:
                continue
            last = item[0] or last
            merged.append((last, name, i, (last, *item[1:])))
    merged.sort(key=lambda x: (x[0], x[1], x[2]))
    for _, name, _, item in merged:
        emit(name, item, args)
    if not args.follow:
        return

    # 따라 보기: 파일 끝부터 새로 붙는 줄을 바로 보인다
    files = {}
    for name in args.names:
        p = logdir / f"{name}.log"
        f = p.open("r", encoding="utf-8", errors="replace") if p.exists() else None
        if f:
            f.seek(0, 2)
        files[name] = [p, f, ""]
    try:
        while True:
            quiet = True
            for name, slot in files.items():
                p, f, buf = slot
                if f is None:
                    if p.exists():
                        slot[1] = p.open("r", encoding="utf-8", errors="replace")
                    continue
                chunk = f.read()
                if not chunk:
                    # 서비스를 다시 띄우면 로그 파일이 새로 쓰인다 — 줄어들었으면 처음부터
                    if p.exists() and p.stat().st_size < f.tell():
                        f.seek(0)
                    continue
                quiet = False
                buf += chunk
                *lines, buf = buf.split("\n")
                slot[2] = buf
                for raw in lines:
                    item = shape(name, raw)
                    if item:
                        emit(name, item, args)
            sys.stdout.flush()
            if quiet:
                time.sleep(0.3)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
