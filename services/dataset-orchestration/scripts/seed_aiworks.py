"""AI Works 테이블 개발용 시드: 사용자 2명 + PCB 식각률 모델 쌍.

  사용자 ① model-owner@aiworks.local — 모델과 학습 데이터셋을 등록하는 사람
  사용자 ② data-user@aiworks.local   — 레거시 데이터를 올려 AI-Ready 데이터셋을 만드는 사람 (서비스의 현재 사용자)

모델 쌍은 최종 AAS 와 실제 파일로 만든다. 파일은 RustFS 에 올리고 storage_object 행을 만든다.
  ai_model / model_version        ← AAS AIModelNameplateForManufacturing + CatBoost_best.cbm
  ai_dataset / dataset_version    ← AAS AIDatasetForManufacturing + 학습 데이터셋 CSV
  aas_composition                 ← 사용자 ① 의 (데이터셋, 모델) 쌍
  storage_object                  ← 모델 파일 · 데이터셋 CSV · annotation · AAS JSON

원본 파일은 수정하지 않고 그대로 올린다. 여러 번 실행해도 같은 행을 다시 만들지 않는다.

실행 (저장소 루트에서):
  set -a; . ./.env; set +a   # AIWORKS_DATABASE_URL · AIWORKS_S3_* 가 들어 있다(이름은 .env.example)
  cd services/dataset-orchestration && poetry run python scripts/seed_aiworks.py

사용자만 넣기 (모델은 화면의 모델 등록으로 직접 넣을 때, RustFS 접속 정보 불필요):
  cd services/dataset-orchestration && poetry run python scripts/seed_aiworks.py --users-only
"""
from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import sys
from pathlib import Path
from typing import Any, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import psycopg  # noqa: E402
from psycopg import sql  # noqa: E402
from psycopg.types.json import Jsonb  # noqa: E402

from app.aiworks.config import DEFAULT_DATA_USER_EMAIL, AiWorksSettings  # noqa: E402
from app.ingestion.config import IngestionSettings  # noqa: E402
from app.storage_layout import object_store_from  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DIR = REPO_ROOT / "test" / "data" / "pcb_etching" / "model"
MODEL_OWNER_EMAIL = "model-owner@aiworks.local"
MODEL_BUCKET = os.getenv("AIWORKS_MODEL_BUCKET", "aas-models")  # RegistryEngine 과 같은 이름 · 기본값


# ---------------------------------------------------------------------------- AAS → 값
def _mt(el: dict) -> str:
    mt = el.get("modelType")
    return mt.get("name", "") if isinstance(mt, dict) else (mt or "")


def plain(el: dict) -> Any:
    """SubmodelElement → JSON 값 (컬렉션은 idShort 를 키로 하는 dict)."""
    mt, v = _mt(el), el.get("value")
    if mt in ("SubmodelElementCollection", "SubmodelElementList"):
        return {(c.get("idShort") or str(i)): plain(c) for i, c in enumerate(v or [])}
    if mt == "Range":
        return {"min": el.get("min"), "max": el.get("max")}
    return v


def submodel(env: dict, id_short: str) -> dict:
    for sm in env.get("submodels", []):
        if sm.get("idShort") == id_short:
            return {e.get("idShort"): plain(e) for e in sm.get("submodelElements", [])}
    raise SystemExit(f"AAS 에 {id_short} 서브모델이 없습니다")


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------- DB
def one(cur, query: str, params: tuple = ()) -> Optional[Any]:
    cur.execute(query, params)
    row = cur.fetchone()
    return row[0] if row else None


def ensure_user(cur, email: str, organization: str) -> int:
    uid = one(cur, "SELECT app_user_id FROM app_user WHERE email = %s", (email,))
    if uid is None:
        uid = one(cur, "INSERT INTO app_user (email, organization, created_at) VALUES (%s, %s, now()) "
                       "RETURNING app_user_id", (email, organization))
        print(f"  app_user        + {uid} {email}")
    return int(uid)


def put_object(cur, store, uid: int, path: Path, key: str, object_type: str) -> int:
    store.put_file(MODEL_BUCKET, key, path, mimetypes.guess_type(path.name)[0])
    so = one(cur, """
        INSERT INTO storage_object (bucket_name, object_key, file_name, object_type, size_bytes, content_hash,
                                    content_type, created_at, created_by_app_user_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s, now(), %s)
        ON CONFLICT (bucket_name, object_key) DO UPDATE
           SET size_bytes = EXCLUDED.size_bytes, content_hash = EXCLUDED.content_hash, file_name = EXCLUDED.file_name
        RETURNING storage_object_id
        """, (MODEL_BUCKET, key, path.name, object_type, path.stat().st_size, sha256(path),
              mimetypes.guess_type(path.name)[0], uid))
    print(f"  storage_object  = {so} {MODEL_BUCKET}/{key}")
    return int(so)


def audit(cur, action: str, table: str, target_id: int, label: str, detail: dict) -> None:
    cur.execute("INSERT INTO audit_log (occurred_at, actor_kind, actor_label, action, target_table, target_id, "
                "target_label, result, detail) VALUES (now(), 'system', 'seed_aiworks', %s, %s, %s, %s, 'ok', %s)",
                (action, table, target_id, label, Jsonb(detail)))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", type=Path, default=DEFAULT_DIR, help="모델 쌍 파일 폴더")
    ap.add_argument("--aas", default="pcb_etching_IDTA 02058-1-0_Template_2차년도_소현 수정_261022.json")
    ap.add_argument("--model-file", default="CatBoost_best.cbm")
    ap.add_argument("--dataset-file", default="pre_complete_before_20250901.csv", help="모델 학습 데이터셋 (기준 데이터)")
    ap.add_argument("--annotation", default="pcb_etching_rate_annotation.xlsx")
    ap.add_argument("--users-only", action="store_true", help="사용자 2명만 넣고 모델 쌍은 넣지 않는다 (모델은 화면에서 등록)")
    args = ap.parse_args()

    settings = AiWorksSettings()
    if not settings.enabled:
        raise SystemExit("AIWORKS_DATABASE_URL 이 없습니다 (저장소 루트 .env 를 읽어 주세요)")
    if args.users_only:
        with psycopg.connect(settings.database_url) as conn, conn.cursor() as cur:
            cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(settings.schema)))
            print("사용자")
            ensure_user(cur, MODEL_OWNER_EMAIL, "KETI")
            ensure_user(cur, os.getenv("AIWORKS_CURRENT_USER_EMAIL", DEFAULT_DATA_USER_EMAIL), "KETI")
        print("완료 (사용자만)")
        return
    ing = IngestionSettings()
    if not ing.s3_endpoint:
        raise SystemExit("AIWORKS_S3_ENDPOINT 가 없습니다 — 모델 파일을 RustFS 에 올려야 합니다")
    store = object_store_from(ing, Path("data"))

    files = {k: args.dir / v for k, v in
             {"aas": args.aas, "model": args.model_file, "dataset": args.dataset_file, "annotation": args.annotation}.items()}
    for k, p in files.items():
        if not p.exists():
            raise SystemExit(f"{k} 파일이 없습니다: {p}")
    env = json.loads(files["aas"].read_text(encoding="utf-8"))
    aas_id = env["assetAdministrationShells"][0]["id"]
    m, d = submodel(env, "AIModelNameplateForManufacturing"), submodel(env, "AIDatasetForManufacturing")
    model_name = (m.get("URIOfTheProduct") or "").split(":")[-2] if m.get("URIOfTheProduct") else "pcb-etching-rate_BO"
    dataset_name = (d.get("URIOfTheProduct") or "").split(":")[-2] if d.get("URIOfTheProduct") else "pcb-etching-rate"
    m_ver, d_ver = str(m.get("Version") or "1.0"), str(d.get("Version") or "1.0")
    m_slug, d_slug = model_name.lower().replace("_", "-"), dataset_name.lower().replace("_", "-")

    with psycopg.connect(settings.database_url) as conn, conn.cursor() as cur:
        cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(settings.schema)))
        print("사용자")
        owner = ensure_user(cur, MODEL_OWNER_EMAIL, "KETI")
        ensure_user(cur, os.getenv("AIWORKS_CURRENT_USER_EMAIL", DEFAULT_DATA_USER_EMAIL), "KETI")

        print("파일 → RustFS")
        so_model = put_object(cur, store, owner, files["model"], f"models/{m_slug}/{m_ver}/{files['model'].name}", "model")
        so_aas = put_object(cur, store, owner, files["aas"], f"models/{m_slug}/{m_ver}/aas.json", "aas")
        so_data = put_object(cur, store, owner, files["dataset"], f"datasets/{d_slug}/{d_ver}/{files['dataset'].name}", "dataset")
        so_ann = put_object(cur, store, owner, files["annotation"], f"datasets/{d_slug}/{d_ver}/{files['annotation'].name}",
                            "annotation")

        print("모델")
        mid = one(cur, "SELECT ai_model_id FROM ai_model WHERE product_aas_identifier = %s AND name = %s "
                       "AND deleted_at IS NULL", (aas_id, model_name))
        if mid is None:
            mid = one(cur, "INSERT INTO ai_model (name, task_type, description, tags, product_aas_identifier, "
                           "updated_by_app_user_id) VALUES (%s, 'regression', %s, %s, %s, %s) RETURNING ai_model_id",
                      (model_name, "PCB 식각률(A1523) 예측 CatBoost 모델 — 목표 식각률을 맞추는 C/V SPEED 추천에 사용",
                       ["pcb", "etching", "catboost"], aas_id, owner))
            audit(cur, "seed.model_created", "ai_model", mid, model_name, {"aas_id": aas_id})
        mvid = one(cur, "SELECT ai_model_version_id FROM model_version WHERE ai_model_id = %s AND version = %s", (mid, m_ver))
        if mvid is None:
            mvid = one(cur, """
                INSERT INTO model_version (ai_model_id, version, storage_object_id, storage, content_hash,
                    contact_information, kind_of_learning, inputs, preprocessing, outputs, training_results, details,
                    ai_type_specific_information)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING ai_model_version_id
                """, (mid, m_ver, so_model, str(m.get("Storage") or ""), sha256(files["model"]),
                      Jsonb(m.get("ContactInformation") or {}), Jsonb(m.get("KindOfLearning") or {}),
                      Jsonb(m.get("Inputs") or {}), m.get("Inputs", {}).get("Preprocessing"),
                      Jsonb(m.get("Outputs") or {}), Jsonb(m.get("TrainingResults") or {}),
                      Jsonb({**(m.get("Details") or {}), "aas_storage_object_id": so_aas}),
                      Jsonb(m.get("AITypeSpecificInformation") or {})))
            audit(cur, "seed.model_version_created", "model_version", mvid, f"{model_name} {m_ver}",
                  {"storage_object_id": so_model, "aas_storage_object_id": so_aas})
        cur.execute("UPDATE ai_model SET current_model_version_id = %s, updated_at = now() WHERE ai_model_id = %s", (mvid, mid))
        print(f"  ai_model        = {mid} {model_name}  (model_version {mvid}, v{m_ver})")

        print("데이터셋")
        did = one(cur, "SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier = %s AND name = %s "
                       "AND deleted_at IS NULL", (aas_id, dataset_name))
        if did is None:
            did = one(cur, "INSERT INTO ai_dataset (name, task_type, description, tags, product_aas_identifier, "
                           "updated_by_app_user_id) VALUES (%s, 'regression', %s, %s, %s, %s) RETURNING ai_dataset_id",
                      (dataset_name, f"PCB 식각률 모델 학습 데이터셋 ({files['dataset'].name})",
                       ["pcb", "etching"], aas_id, owner))
            audit(cur, "seed.dataset_created", "ai_dataset", did, dataset_name, {"aas_id": aas_id})
        dvid = one(cur, "SELECT aid_version_id FROM dataset_version WHERE aid_id = %s AND version = %s", (did, d_ver))
        if dvid is None:
            labeled = d.get("Labeled") or {}
            dvid = one(cur, """
                INSERT INTO dataset_version (aid_id, version, storage_object_id, storage, content_hash,
                    contact_information, labeled, is_labeled, size_information, metadata, boundary_conditions)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING aid_version_id
                """, (did, d_ver, so_data, str(d.get("Storage") or ""), sha256(files["dataset"]),
                      Jsonb(d.get("ContactInformation") or {}),
                      Jsonb({**labeled, "annotation_storage_object_id": so_ann}), bool(labeled),
                      Jsonb(d.get("SizeInformation") or {}),
                      Jsonb({**(d.get("MetaData") or {}), "Metrics": d.get("Metrics")}),
                      Jsonb(d.get("BoundaryConditions") or {})))
            audit(cur, "seed.dataset_version_created", "dataset_version", dvid, f"{dataset_name} {d_ver}",
                  {"storage_object_id": so_data, "annotation_storage_object_id": so_ann})
        cur.execute("UPDATE ai_dataset SET current_dataset_version_id = %s, updated_at = now() WHERE ai_dataset_id = %s",
                    (dvid, did))
        print(f"  ai_dataset      = {did} {dataset_name}  (dataset_version {dvid}, v{d_ver})")

        print("모델 쌍")
        cid = one(cur, "SELECT aas_composition_id FROM aas_composition WHERE app_user_id = %s AND ai_dataset_id = %s "
                       "AND ai_model_id = %s", (owner, did, mid))
        if cid is None:
            cid = one(cur, "INSERT INTO aas_composition (app_user_id, ai_dataset_id, ai_model_id) VALUES (%s, %s, %s) "
                           "RETURNING aas_composition_id", (owner, did, mid))
            audit(cur, "seed.composition_created", "aas_composition", cid, f"{model_name} + {dataset_name}",
                  {"ai_model_id": mid, "ai_dataset_id": did})
        print(f"  aas_composition = {cid}")
    print("완료")


if __name__ == "__main__":
    main()
