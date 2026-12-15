# 올린 판 전부의 학습 계약을 한 번 맞춘다: uv run python -m app.sync_train_contracts [--limit N]
# 끝에 status · 낱말별 셈을 한 줄 로그로 남긴다. DB 에 닿지 못하면 종료 코드 1.
import argparse
import logging
from collections import Counter

from . import db_contract, db_read, deploy_engine
from .errors import RegistrationError
from .settings import load_sync_settings
from .train_contract import sync_one

log = logging.getLogger("registry-engine")
_ENGINE_TIMEOUT = 5.0


def main(argv: list[str] | None = None) -> int:
    """판마다 sync_one 을 부르고 셈을 로그로 남긴다."""
    parser = argparse.ArgumentParser(prog="sync_train_contracts")
    parser.add_argument("--limit", type=int, default=200)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    s = load_sync_settings()
    try:
        rows = db_read.list_registrations(s.db_url, args.limit)
    except RegistrationError as e:
        log.error("DB 에 연결하지 못했다: %s", e.code)
        return 1
    counts: Counter[str] = Counter()
    for row in rows:
        out = sync_one(
            row["ai_model_version_id"],
            model_status=lambda v: deploy_engine.model_version_status(s.deploy_engine_url, v, _ENGINE_TIMEOUT),
            read_contract=lambda v: deploy_engine.train_contract(s.deploy_engine_url, v, _ENGINE_TIMEOUT),
            write=lambda v, form: db_contract.write_train_contract(s.db_url, v, form),
        )
        counts[out.status if out.notice is None else f"{out.status}:{out.notice}"] += 1
    log.info("학습 계약 맞추기 끝: versions=%d %s", len(rows), dict(sorted(counts.items())))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
