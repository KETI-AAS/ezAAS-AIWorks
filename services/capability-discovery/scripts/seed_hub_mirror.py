"""로컬 시험용 — 허브 동기화 표(서버2 미러 자리)에 AAS 하나를 인스턴스 한 줄로 넣는다.

로컬 aiworks-db 의 hub_aas_instance · hub_aas_instance_submodel 은 비어 있다(미러링은 서버2 에서만 돈다).
그러면 모델 등록 화면의 허브 목록이 비어 고를 것이 없으므로, AAS JSON 파일 하나를 실제 미러와 같은 꼴로 넣는다.

- 셸 id 는 원본 그대로 둔다(dataset-orchestration 이 같은 셸 id 로 모델을 찾는다).
- 목록 조건(지워지지 않음 · hub_status success · 서브모델 줄에 AID 와 AIMN)을 맞춘다.
  AID(데이터셋) · AIMN(모델 명판) 판정은 등록 서비스와 같은 규칙(app.nameplate · app.dataset)을 쓴다.
- 서브모델 내용은 실제 미러처럼 서브모델 표 submodel_json 에 한 겹 배열로 넣고, 인스턴스 행의 aas_submodels_json 은 빈 배열로 둔다.
- 같은 인스턴스 번호로 다시 돌리면 그 인스턴스 줄과 서브모델 줄을 새로 쓴다(여러 번 돌려도 된다).
- hub_extra 에 seeded_by 를 남겨 실제 미러 자료와 구분한다.

쓰는 법(저장소 맨 위에서):
  set -a; . ./.env; set +a
  services/capability-discovery/.venv/bin/python services/capability-discovery/scripts/seed_hub_mirror.py
  # 다른 AAS: --aas <json 경로> --key <인스턴스 번호> --name <목록 이름>
접속 문자열은 환경 변수 AIWORKS_DATABASE_URL 에서만 읽고 찍지 않는다.
"""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

from app import dataset, nameplate  # noqa: E402

DEFAULT_AAS = REPO_ROOT / "test" / "data" / "pcb_etching" / "model" / "pcb_etching_IDTA 02058-1-0_Template_2차년도_소현 수정_261022.json"
DEFAULT_KEY = 900000001  # 실제 허브 인스턴스 번호와 겹치지 않게 시험용 대역(9억대)을 쓴다
SEEDED_BY = "seed_hub_mirror"


def roles(environment: dict) -> dict[str, str]:
    """서브모델 id → capa_submodel_type(AIMN 명판 · AID 데이터셋). 등록 서비스와 같은 찾기 규칙."""
    plate = nameplate.find_submodel(environment, semantic_ids=nameplate.NAMEPLATE_SEMANTIC_IDS,
                                    id_shorts=nameplate.NAMEPLATE_ID_SHORTS, missing_code="seed.nameplate_missing", label="명판")
    data = nameplate.find_submodel(environment, semantic_ids=dataset.DATASET_SEMANTIC_IDS,
                                   id_shorts=dataset.DATASET_ID_SHORTS, missing_code="seed.dataset_missing", label="데이터셋")
    return {plate["id"]: "AIMN", data["id"]: "AID"}


def _semantic(sm: dict) -> str | None:
    keys = (sm.get("semanticId") or {}).get("keys") or []
    return keys[0].get("value") if keys else None


def seed(dsn: str, aas_path: Path, key: int, name: str | None) -> dict:
    raw = aas_path.read_bytes()
    env = json.loads(raw)
    shells, submodels = env.get("assetAdministrationShells") or [], env.get("submodels") or []
    if len(shells) != 1:
        sys.exit(f"셸이 하나여야 한다(지금 {len(shells)}개)")
    shell = shells[0]
    kind = roles(env)
    name = name or shell.get("idShort") or shell["id"]
    extra = Jsonb({"seeded_by": SEEDED_BY, "source_file": aas_path.name})
    with psycopg.connect(dsn, connect_timeout=5) as conn:
        conn.execute(
            "INSERT INTO hub_aas_instance (hub_instance_key, hub_instance_name, aas_identifier, aas_id_short, hub_is_deleted,"
            " hub_status, hub_created_at, hub_updated_at, hub_submodel_count, aas_shells_json, aas_submodels_json,"
            " aas_concept_desc_json, payload_hash, hub_extra)"
            " VALUES (%s,%s,%s,%s,'N','success',now(),now(),%s,%s,'[]'::jsonb,%s,%s,%s)"
            " ON CONFLICT (hub_instance_key) DO UPDATE SET hub_instance_name=EXCLUDED.hub_instance_name,"
            " aas_identifier=EXCLUDED.aas_identifier, aas_id_short=EXCLUDED.aas_id_short, hub_is_deleted='N',"
            " hub_status='success', hub_updated_at=now(), hub_submodel_count=EXCLUDED.hub_submodel_count,"
            " aas_shells_json=EXCLUDED.aas_shells_json, aas_submodels_json=EXCLUDED.aas_submodels_json,"
            " aas_concept_desc_json=EXCLUDED.aas_concept_desc_json, payload_hash=EXCLUDED.payload_hash,"
            " hub_extra=EXCLUDED.hub_extra, synced_at=now(), missing_since=NULL",
            (key, name, shell["id"], shell.get("idShort"), len(submodels), Jsonb(shells),
             Jsonb(env.get("conceptDescriptions") or []), hashlib.sha256(raw).hexdigest(), extra),
        )
        conn.execute("DELETE FROM hub_aas_instance_submodel WHERE hub_instance_key = %s", (key,))
        for i, sm in enumerate(submodels, start=1):
            conn.execute(
                "INSERT INTO hub_aas_instance_submodel (hub_instance_key, hub_submodel_key, submodel_identifier,"
                " submodel_id_short, submodel_semantic_id, submodel_kind, capa_submodel_type, submodel_json,"
                " hub_created_at, hub_updated_at, hub_extra) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,now(),now(),%s)",
                (key, key * 100 + i, sm.get("id"), sm.get("idShort"), _semantic(sm), sm.get("kind"),
                 kind.get(sm.get("id")), Jsonb([sm]), extra),
            )
        # 동기화 상태 한 줄(목록 화면의 「동기화 기준 시각」 재료). 실제 미러 행이 있으면 건드리지 않는다.
        conn.execute(
            "INSERT INTO hub_sync_state (target, last_run_at, last_delta_run_at, consecutive_failures)"
            " VALUES ('aas_instance', now(), now(), 0) ON CONFLICT (target) DO NOTHING"
        )
    return {"instance_key": key, "name": name, "shell_id": shell["id"],
            "submodels": {sm.get("idShort"): kind.get(sm.get("id")) for sm in submodels}}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--aas", type=Path, default=DEFAULT_AAS, help="AAS JSON 파일 (기본: PCB 식각 모델 AAS)")
    ap.add_argument("--key", type=int, default=DEFAULT_KEY, help=f"허브 인스턴스 번호 (기본 {DEFAULT_KEY})")
    ap.add_argument("--name", help="목록에 보일 이름 (기본: 셸 idShort)")
    a = ap.parse_args()
    dsn = os.environ.get("AIWORKS_DATABASE_URL", "").strip()
    if not dsn:
        sys.exit("환경 변수 AIWORKS_DATABASE_URL 이 없다")
    print(json.dumps(seed(dsn, a.aas, a.key, a.name), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
