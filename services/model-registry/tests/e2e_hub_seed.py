"""끝 시험용 — 시험 스택 PG 의 Hub 동기화 표에 인스턴스 한 줄을 넣는다(카드 0135: 등록은 Hub 목록에서 고른 인스턴스로만).

AASX 하나를 우리 읽기(aasx.read_environment)로 읽어, 셸 id 에 꼬리를 붙여(같은 셸 · 판이면 등록이 409 이므로 돌릴 때마다 새 셸)
hub_aas_instance 한 줄(목록 조건 안: 지워지지 않음 · status success)과 hub_aas_instance_submodel 줄(AID · AIMN)을 넣는다.
접속 문자열은 환경 변수(기본 E2E_HUB_SEED_DSN)에서만 읽고 찍지 않는다. 사람 스택 PG(55441)와 서버2 거울 터널(55452)은 거절한다.
pytest 가 모으지 않는 이름이다(test_ 로 시작하지 않음).
File 값(카드 0155 · 서버2 꼴로): --files attach 면 데이터셋 서브모델의 AnnotationFile 값을 `/aas_files/aas/<번호>/a.csv` 로 바꾸고, 같은 서브모델에
컬렉션 E2eFiles 를 덧붙인다 — Table `b.xlsx` · Dash `-` · TextNone `None` · Link `http://example.invalid/x.png` · Missing `/aas_files/aas/<번호>/gone.png`
(가짜 Hub 가 a.csv · b.xlsx 만 가지면 담음 2 · 못 담음 1). --files none 이면 모든 File 값을 `-` 로(첨부 없는 AAS — 등록은 Hub 에 닿지 않는다). 주지 않으면 원본 그대로.
쓰는 법: uv run python -m tests.e2e_hub_seed --aasx <파일> --name <목록 이름> [--key <번호>] [--dsn-env 이름] [--files attach|none]
출력: 한 줄 JSON {"instance_key", "name", "shell_id"}.
"""
import argparse
import json
import os
import sys
import time

import psycopg
from psycopg.conninfo import conninfo_to_dict

from app import aasx, dataset, nameplate

_REFUSED_PORTS = {"55441", "55452"}  # 사람 스택 PG · 서버2 거울 터널


def _role(environment: dict) -> dict[str, str]:
    """서브모델 id → capa_submodel_type(AIMN 명판 · AID 데이터셋). 찾는 규칙은 등록 서비스와 같다."""
    plate = nameplate.find_submodel(environment, semantic_ids=nameplate.NAMEPLATE_SEMANTIC_IDS,
                                    id_shorts=nameplate.NAMEPLATE_ID_SHORTS, missing_code="seed.nameplate_missing", label="명판")
    data = nameplate.find_submodel(environment, semantic_ids=dataset.DATASET_SEMANTIC_IDS,
                                   id_shorts=dataset.DATASET_ID_SHORTS, missing_code="seed.dataset_missing", label="데이터셋")
    return {plate["id"]: "AIMN", data["id"]: "AID"}


def _renamed(environment: dict, tail: str) -> tuple[dict, str]:
    env = json.loads(json.dumps(environment))
    shell = env["assetAdministrationShells"][0]
    shell["id"] = f"{shell['id']}-{tail}"
    return env, shell["id"]


def _walk_files(node, out: list) -> None:
    if isinstance(node, dict):
        if node.get("modelType") == "File":
            out.append(node)
        for v in node.values():
            _walk_files(v, out)
    elif isinstance(node, list):
        for v in node:
            _walk_files(v, out)


def _file_values(env: dict, mode: str, key: int) -> None:
    """File 값을 서버2 꼴로 맞춘다(mode: attach | none). env 를 제자리에서 고친다 — 시험 자료 꾸미기."""
    if mode == "none":
        files: list[dict] = []
        _walk_files(env, files)
        for f in files:
            f["value"] = "-"
        return
    ds_id = _role(env)
    ds = next(sm for sm in env["submodels"] if ds_id.get(sm.get("id")) == "AID")
    files = []
    _walk_files(ds, files)
    for f in files:
        if f.get("idShort") == "AnnotationFile":
            f["value"] = f"/aas_files/aas/{key}/a.csv"

    def file_el(name: str, value: str) -> dict:
        return {"modelType": "File", "idShort": name, "contentType": "application/octet-stream", "value": value}

    ds.setdefault("submodelElements", []).append({"modelType": "SubmodelElementCollection", "idShort": "E2eFiles", "value": [
        file_el("Table", "b.xlsx"), file_el("Dash", "-"), file_el("TextNone", "None"),
        file_el("Link", "http://example.invalid/x.png"), file_el("Missing", f"/aas_files/aas/{key}/gone.png")]})


def seed(dsn: str, aasx_path: str, name: str, key: int | None, files: str | None = None) -> dict:
    read = aasx.read_environment(aasx_path)
    env, shell_id = _renamed(read["environment"], f"e2e{time.strftime('%Y%m%d%H%M%S')}")
    roles = _role(env)
    shell = env["assetAdministrationShells"][0]
    with psycopg.connect(dsn, autocommit=False, connect_timeout=5) as conn:
        if key is None:
            key = conn.execute("SELECT coalesce(max(hub_instance_key), 900000) + 1 FROM hub_aas_instance").fetchone()[0]
        if files:
            _file_values(env, files, key)
        conn.execute(
            "INSERT INTO hub_aas_instance (hub_instance_key, hub_instance_name, aas_identifier, aas_id_short, hub_is_deleted,"
            " hub_status, hub_updated_at, hub_submodel_count, aas_shells_json, aas_submodels_json, aas_concept_desc_json)"
            " VALUES (%s,%s,%s,%s,'N','success',now(),%s,%s::jsonb,%s::jsonb,%s::jsonb)",
            (key, name, shell_id, shell.get("idShort"), len(env["submodels"]),
             json.dumps(env["assetAdministrationShells"], ensure_ascii=False),
             json.dumps(env["submodels"], ensure_ascii=False),
             json.dumps(env.get("conceptDescriptions") or [], ensure_ascii=False)),
        )
        for i, sm in enumerate(env["submodels"], start=1):
            conn.execute(
                "INSERT INTO hub_aas_instance_submodel (hub_instance_key, hub_submodel_key, capa_submodel_type, submodel_json)"
                " VALUES (%s,%s,%s,%s::jsonb)",
                (key, key * 100 + i, roles.get(sm.get("id")), json.dumps([sm], ensure_ascii=False)),
            )
        conn.commit()
    return {"instance_key": key, "name": name, "shell_id": shell_id}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aasx", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--key", type=int)
    ap.add_argument("--dsn-env", default="E2E_HUB_SEED_DSN")
    ap.add_argument("--files", choices=["attach", "none"], help="File 값을 서버2 꼴로 맞춘다(위 설명). 주지 않으면 원본 그대로")
    a = ap.parse_args()
    dsn = os.environ.get(a.dsn_env, "").strip()
    if not dsn:
        sys.exit(f"환경 변수 {a.dsn_env} 가 없다")
    port = str(conninfo_to_dict(dsn).get("port") or "5432")
    if port in _REFUSED_PORTS:
        sys.exit(f"포트 {port} 는 사람 스택 PG 또는 서버2 거울 터널이다 — 시험 스택 PG 만 받는다")
    print(json.dumps(seed(dsn, a.aasx, a.name, a.key, a.files), ensure_ascii=False))


if __name__ == "__main__":
    main()
