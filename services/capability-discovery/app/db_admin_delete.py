# 관리자의 AI 페어 삭제(registry 0254). 모델 버전 하나와 거기 딸린 행을 한 트랜잭션에서 지운다 — 지우기 전에 되살림 SQL 파일을 먼저 쓴다.
# 엔진 표도 여기서 직접 지운다(db_supersede 와 같은 꼴). 엔진이 표 · FK 를 더하면 아래 KNOWN_FKS 와 어긋나 시험이 빨개진다.
# 단위: 그 버전. 모델의 마지막 남은 버전이면 짝(aas_composition · aas_instance) · 모델, 같은 AAS 의 대신된 흔적(0262)까지.
# 나눠 쓰는 행(다른 짝이 쓰는 데이터셋 · 다른 행이 가리키는 객체 행)은 남긴다. 객체 저장소의 파일은 지우지 않는다.
# audit_log · env_profile · Hub 표는 건드리지 않는다.
import hashlib
import json
import logging
import os
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

import psycopg

from .audit import write_audit
from .db import UNDECIDED_DATASET
from .errors import RegistrationError
from .logsetup import current_request_id

log = logging.getLogger("capability-discovery")

ADMIN_ROLE = "Admin"
AUDIT_ACTION = "pair.delete"

_OUTPUT = ("(job_kind = 'prep' AND job_id = ANY(%(prep)s::bigint[]))"
           " OR (job_kind = 'train' AND job_id = ANY(%(runs)s::bigint[]))"
           " OR (job_kind = 'inference' AND job_id = ANY(%(infer)s::bigint[]))")

# 지우는 순서(FK 를 따라 자식부터). (표, 행 열쇠, 고르는 조건). 되살림은 이 순서를 거꾸로 넣는다.
DELETE_ORDER: tuple[tuple[str, str, str], ...] = (
    ("job_output_line", "concat_ws(':', job_kind, job_id, seq)", _OUTPUT),
    ("job_output_state", "concat_ws(':', job_kind, job_id)", _OUTPUT),
    ("inference_result", "inference_result_id::text", "inference_result_id = ANY(%(iresults)s::bigint[])"),
    ("inference_job_event", "inference_job_event_id::text", "inference_job_id = ANY(%(infer)s::bigint[])"),
    ("inference_job", "inference_job_id::text", "inference_job_id = ANY(%(infer)s::bigint[])"),
    ("train_result", "train_result_id::text", "train_run_id = ANY(%(runs)s::bigint[])"),
    ("train_container", "train_run_id::text", "train_run_id = ANY(%(runs)s::bigint[])"),
    ("train_run_event", "train_run_event_id::text", "train_run_id = ANY(%(runs)s::bigint[])"),
    ("train_run", "train_run_id::text", "train_run_id = ANY(%(runs)s::bigint[])"),
    ("train_recipe", "train_recipe_id::text", "train_recipe_id = ANY(%(recipes)s::bigint[])"),
    ("ai_ready_dataset", "ai_ready_dataset_id::text", "ai_ready_dataset_id = ANY(%(ready)s::bigint[])"),
    ("dataset_build", "dataset_build_id::text", "dataset_build_id = ANY(%(builds)s::bigint[])"),
    ("legacy_dataset", "legacy_dataset_id::text", "legacy_dataset_id = ANY(%(legacy)s::bigint[])"),
    ("model_serving", "ai_model_version_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("model_profile", "ai_model_version_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("serving_feature", "serving_feature_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("serving_spec", "serving_spec_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("model_file_spec", "model_file_spec_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("agent_task", "concat_ws(':', prep_job_id, kind, attempt)", "prep_job_id = ANY(%(prep)s::bigint[])"),
    ("prep_job_event", "prep_job_event_id::text", "prep_job_id = ANY(%(prep)s::bigint[])"),
    ("prep_job", "prep_job_id::text", "prep_job_id = ANY(%(prep)s::bigint[])"),
    ("aas_instance", "aas_instance_id::text", "aas_instance_id = ANY(%(instances)s::bigint[])"),
    ("aas_composition", "aas_composition_id::text", "aas_composition_id = ANY(%(comps)s::bigint[])"),
    ("model_version", "ai_model_version_id::text", "ai_model_version_id = ANY(%(versions)s::bigint[])"),
    ("ai_model", "ai_model_id::text", "ai_model_id = ANY(%(models)s::bigint[])"),
    ("dataset_version", "aid_version_id::text", "aid_version_id = ANY(%(dversions)s::bigint[])"),
    ("ai_dataset", "ai_dataset_id::text", "ai_dataset_id = ANY(%(datasets)s::bigint[])"),
    ("storage_object", "storage_object_id::text", "storage_object_id = ANY(%(objects)s::bigint[])"),
)

# 지우는 표를 가리키는 FK 전부(자식 표, 자식 칸, 부모 표) → 다루는 법.
# delete = 함께 지움 · keep = 가리키는 행이 남으면 부모를 남김 · guard = 걸리면 거절 · unlink = 칸만 비움(되살림에 적음)
KNOWN_FKS: dict[tuple[str, str, str], str] = {
    ("dataset_version", "aid_id", "ai_dataset"): "delete",
    ("model_version", "ai_model_id", "ai_model"): "delete",
    ("aas_composition", "ai_dataset_id", "ai_dataset"): "keep",
    ("aas_composition", "ai_model_id", "ai_model"): "delete",
    ("aas_instance", "aas_composition_id", "aas_composition"): "delete",
    ("dataset_version", "storage_object_id", "storage_object"): "keep",
    ("model_version", "storage_object_id", "storage_object"): "keep",
    ("legacy_dataset", "storage_object_id", "storage_object"): "keep",
    ("dataset_build", "ai_model_version_id", "model_version"): "delete",
    ("dataset_build", "legacy_dataset_id", "legacy_dataset"): "keep",
    ("ai_ready_dataset", "dataset_build_id", "dataset_build"): "delete",
    ("ai_ready_dataset", "storage_object_id", "storage_object"): "keep",
    ("prep_job", "ai_model_version_id", "model_version"): "delete",
    ("prep_job_event", "prep_job_id", "prep_job"): "delete",
    ("model_file_spec", "ai_model_version_id", "model_version"): "delete",
    ("model_file_spec", "prep_job_id", "prep_job"): "delete",
    ("serving_spec", "ai_model_version_id", "model_version"): "delete",
    ("serving_spec", "model_file_spec_id", "model_file_spec"): "delete",
    ("serving_feature", "ai_model_version_id", "model_version"): "delete",
    ("inference_job", "aas_composition_id", "aas_composition"): "delete",
    ("inference_job", "ai_model_version_id", "model_version"): "delete",
    ("inference_job", "aid_version_id", "dataset_version"): "keep",
    ("inference_job", "ai_ready_dataset_id", "ai_ready_dataset"): "guard",
    ("inference_job", "input_storage_object_id", "storage_object"): "keep",
    ("inference_job", "log_storage_object_id", "storage_object"): "keep",
    ("inference_job", "triggered_by_train_run_id", "train_run"): "delete",
    ("inference_job_event", "inference_job_id", "inference_job"): "delete",
    ("inference_result", "inference_job_id", "inference_job"): "delete",
    ("inference_result", "ai_model_version_id", "model_version"): "delete",
    ("inference_result", "ai_model_id", "ai_model"): "delete",
    ("inference_result", "aas_composition_id", "aas_composition"): "delete",
    ("inference_result", "output_storage_object_id", "storage_object"): "keep",
    ("train_run", "aas_composition_id", "aas_composition"): "delete",
    ("train_run", "train_recipe_id", "train_recipe"): "keep",
    ("train_run", "base_ai_model_version_id", "model_version"): "delete",
    ("train_run", "aid_version_id", "dataset_version"): "keep",
    ("train_run", "ai_ready_dataset_id", "ai_ready_dataset"): "guard",
    ("train_run", "checkpoint_storage_object_id", "storage_object"): "keep",
    ("train_result", "train_run_id", "train_run"): "delete",
    # 이 버전에서 생긴 버전이 있으면 guard. 지우는 버전이 남의 학습이 낸 것이면 그 학습 결과의 칸만 비운다(unlink)
    ("train_result", "produced_model_version_id", "model_version"): "unlink",
    ("train_result", "bundle_storage_object_id", "storage_object"): "keep",
    ("train_result", "aasx_storage_object_id", "storage_object"): "keep",
    ("train_run_event", "train_run_id", "train_run"): "delete",
    ("model_serving", "ai_model_version_id", "model_version"): "delete",
    ("model_profile", "ai_model_version_id", "model_version"): "delete",
    ("agent_task", "prep_job_id", "prep_job"): "delete",
    ("train_container", "train_run_id", "train_run"): "delete",
    ("hub_aas_instance", "ingested_aas_instance_id", "aas_instance"): "guard",
    ("hub_aas_instance", "aasx_storage_object_id", "storage_object"): "keep",
}
# FK 없이 이어진 것 — pg_constraint 로는 안 보인다. 시험이 하나씩 심어 본다.
LINKS_WITHOUT_FK = (
    "job_output_line.(job_kind, job_id)", "job_output_state.(job_kind, job_id)", "job_slot.(held_by_kind, held_by_job_id)",
    "model_version.details._registry.dataset_version_id", "model_version.details._registry.aasx_sha256",
)


@dataclass(frozen=True)
class Blocker:
    code: str
    message: str
    items: tuple[str, ...] = ()


@dataclass(frozen=True)
class Plan:
    version_id: int
    whole_pair: bool  # 모델의 마지막 남은 버전이라 짝 · 모델까지 지우는가
    name: str
    aas_identifier: str | None
    version_label: str | None
    pair_ids: dict[str, int | None]  # 감사에 적는 짝 번호(모델 · 짝 · AAS). 버전만 지우면 모델 번호만
    ids: dict[str, list[int]]  # DELETE_ORDER 의 조건이 쓰는 번호들
    rows: dict[str, list[str]]  # 표 → 지울 행 열쇠(행이 있는 표만)
    unlinked: list[tuple[int, int]]  # (train_result_id, 비울 produced_model_version_id)
    current_after: int | None  # 버전만 지울 때 모델의 current 가 옮겨 갈 번호
    kept_dataset: bool  # 다른 곳이 써서 데이터셋을 남기는가
    blockers: list[Blocker]

    @property
    def counts(self) -> dict[str, int]:
        return {table: len(keys) for table, keys in self.rows.items()}

    @property
    def fingerprint(self) -> str:
        body = {"version": self.version_id, "rows": self.rows, "unlinked": self.unlinked,
                "current_after": self.current_after,
                "blockers": [[b.code, list(b.items)] for b in self.blockers]}
        return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

    def body(self) -> dict:
        return {
            "ai_model_version_id": self.version_id, "whole_pair": self.whole_pair, "name": self.name,
            "aas_identifier": self.aas_identifier, "version_label": self.version_label,
            "counts": self.counts, "total": sum(self.counts.values()), "kept_dataset": self.kept_dataset,
            "unlinked_train_results": len(self.unlinked),
            "blockers": [{"code": b.code, "message": b.message, "items": list(b.items)} for b in self.blockers],
            "fingerprint": self.fingerprint,
        }


@dataclass(frozen=True)
class Result:
    version_id: int
    whole_pair: bool
    counts: dict[str, int]
    restore_file: str  # 파일 이름만(자리는 설정)

    def body(self) -> dict:
        return {"ai_model_version_id": self.version_id, "whole_pair": self.whole_pair, "counts": self.counts,
                "total": sum(self.counts.values()), "restore_file": self.restore_file}


def _column(conn: psycopg.Connection, query: str, params: dict) -> list:
    return [r[0] for r in conn.execute(query, params).fetchall()]


def plan(conn: psycopg.Connection, version_id: int, *, lock: bool = False) -> Plan:
    """지울 것과 막는 까닭을 읽는다. lock 이면 뿌리 행은 FOR UPDATE, 잡 · 서빙 행은 FOR UPDATE NOWAIT 로 잠그며 읽는다."""
    wait = " FOR UPDATE" if lock else ""
    nowait = " FOR UPDATE NOWAIT" if lock else ""
    root = conn.execute(
        "SELECT mv.ai_model_id, m.name FROM model_version mv JOIN ai_model m ON m.ai_model_id = mv.ai_model_id"
        " WHERE mv.ai_model_version_id = %s" + (" FOR UPDATE OF mv, m" if lock else ""), (version_id,)).fetchone()
    if root is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 버전이 없다")
    model_id, name = root
    siblings = _column(conn, "SELECT ai_model_version_id FROM model_version WHERE ai_model_id = %(m)s"
                             " AND ai_model_version_id <> %(v)s ORDER BY 1", {"m": model_id, "v": version_id})
    whole = not siblings

    versions, models, comps, instances = [version_id], [], [], []
    pair = conn.execute(
        "SELECT ai.aas_identifier, ai.version_label, c.aas_composition_id, ai.aas_instance_id FROM aas_composition c JOIN aas_instance ai"
        " ON ai.aas_composition_id = c.aas_composition_id WHERE c.ai_model_id = %s ORDER BY c.aas_composition_id DESC LIMIT 1",
        (model_id,)).fetchone()
    if whole:
        models = [model_id]
        comps = _column(conn, "SELECT aas_composition_id FROM aas_composition WHERE ai_model_id = %(m)s ORDER BY 1" + wait,
                        {"m": model_id})
        instances = _column(conn, "SELECT aas_instance_id FROM aas_instance WHERE aas_composition_id = ANY(%(c)s::bigint[])"
                                  " ORDER BY 1" + wait, {"c": comps})
        # 같은 AAS · 같은 판을 대신하며 남긴 흔적(0262): 판 이름이 정확히 `<판>~superseded-<자기 행 번호>` 인 것만
        old = conn.execute(
            "SELECT old.aas_instance_id, old.aas_composition_id, c.ai_model_id FROM aas_instance cur"
            " JOIN aas_instance old ON old.aas_identifier = cur.aas_identifier"
            "  AND old.version_label = cur.version_label || '~superseded-' || old.aas_instance_id"
            " JOIN aas_composition c ON c.aas_composition_id = old.aas_composition_id"
            " WHERE cur.aas_instance_id = ANY(%(i)s::bigint[]) ORDER BY 1" + (" FOR UPDATE OF old, c" if lock else ""),
            {"i": instances}).fetchall()
        for instance_id, comp_id, old_model in old:
            instances.append(instance_id)
            comps.append(comp_id)
            models.append(old_model)
            versions += _column(conn, "SELECT ai_model_version_id FROM model_version WHERE ai_model_id = %(m)s ORDER BY 1"
                                      + wait, {"m": old_model})
    ids: dict[str, list[int]] = {
        "versions": sorted(set(versions)), "models": sorted(set(models)), "comps": sorted(set(comps)),
        "instances": sorted(set(instances)),
    }

    ids["prep"] = _column(conn, "SELECT prep_job_id FROM prep_job WHERE ai_model_version_id = ANY(%(versions)s::bigint[])"
                                " ORDER BY 1" + nowait, ids)
    ids["runs"] = _column(conn, "SELECT train_run_id FROM train_run WHERE base_ai_model_version_id = ANY(%(versions)s::bigint[])"
                                " OR aas_composition_id = ANY(%(comps)s::bigint[]) ORDER BY 1" + nowait, ids)
    ids["infer"] = _column(conn, "SELECT inference_job_id FROM inference_job WHERE ai_model_version_id = ANY(%(versions)s::bigint[])"
                                 " OR aas_composition_id = ANY(%(comps)s::bigint[])"
                                 " OR triggered_by_train_run_id = ANY(%(runs)s::bigint[]) ORDER BY 1" + nowait, ids)
    ids["iresults"] = _column(conn, "SELECT inference_result_id FROM inference_result WHERE ai_model_version_id = ANY(%(versions)s::bigint[])"
                                    " OR ai_model_id = ANY(%(models)s::bigint[]) OR aas_composition_id = ANY(%(comps)s::bigint[])"
                                    " OR inference_job_id = ANY(%(infer)s::bigint[]) ORDER BY 1", ids)
    ids["builds"] = _column(conn, "SELECT dataset_build_id FROM dataset_build WHERE ai_model_version_id = ANY(%(versions)s::bigint[])"
                                  " ORDER BY 1" + wait, ids)
    ids["ready"] = _column(conn, "SELECT ai_ready_dataset_id FROM ai_ready_dataset WHERE dataset_build_id = ANY(%(builds)s::bigint[])"
                                 " ORDER BY 1" + wait, ids)
    ids["legacy"] = _column(conn, "SELECT l.legacy_dataset_id FROM legacy_dataset l WHERE l.legacy_dataset_id IN"
                                  " (SELECT legacy_dataset_id FROM dataset_build WHERE dataset_build_id = ANY(%(builds)s::bigint[]))"
                                  " AND NOT EXISTS (SELECT 1 FROM dataset_build b WHERE b.legacy_dataset_id = l.legacy_dataset_id"
                                  "  AND b.dataset_build_id <> ALL(%(builds)s::bigint[])) ORDER BY 1", ids)
    ids["recipes"] = _column(conn, "SELECT r.train_recipe_id FROM train_recipe r WHERE r.train_recipe_id IN"
                                   " (SELECT train_recipe_id FROM train_run WHERE train_run_id = ANY(%(runs)s::bigint[]))"
                                   " AND NOT EXISTS (SELECT 1 FROM train_run t WHERE t.train_recipe_id = r.train_recipe_id"
                                   "  AND t.train_run_id <> ALL(%(runs)s::bigint[])) ORDER BY 1", ids)
    kept_dataset = _datasets(conn, ids, whole, wait)
    _objects(conn, ids, wait)

    blockers = _blockers(conn, ids, nowait)
    unlinked = [(r[0], r[1]) for r in conn.execute(
        "SELECT train_result_id, produced_model_version_id FROM train_result"
        " WHERE produced_model_version_id = ANY(%(versions)s::bigint[]) AND train_run_id <> ALL(%(runs)s::bigint[])"
        " ORDER BY 1" + wait, ids).fetchall()]
    rows = {}
    for table, key, where in DELETE_ORDER:
        keys = sorted(_column(conn, f"SELECT {key} FROM {table} WHERE {where}", ids))
        if keys:
            rows[table] = keys
    return Plan(version_id=version_id, whole_pair=whole, name=name,
                aas_identifier=pair[0] if pair else None, version_label=pair[1] if pair else None,
                pair_ids={"ai_model_id": model_id, "aas_composition_id": pair[2] if pair and whole else None,
                          "aas_instance_id": pair[3] if pair and whole else None},
                ids=ids, rows=rows, unlinked=unlinked, current_after=None if whole else max(siblings),
                kept_dataset=kept_dataset, blockers=blockers)


def _datasets(conn: psycopg.Connection, ids: dict, whole: bool, wait: str) -> bool:
    """짝의 데이터셋은 아무도 안 쓸 때만 버전까지 지운다. 하나라도 쓰면 버전도 남긴다(학습 계약이 현재 버전에 산다).
    ids 에 datasets · dversions 를 채우고, 남기는 데이터셋이 있었는지 돌려준다."""
    ids["datasets"], ids["dversions"] = [], []
    used = _column(conn, "SELECT d.ai_dataset_id FROM ai_dataset d WHERE d.product_aas_identifier <> %(undecided)s"
                         " AND d.ai_dataset_id IN (SELECT ai_dataset_id FROM aas_composition c"
                         "  JOIN model_version v ON v.ai_model_id = c.ai_model_id"
                         "  WHERE v.ai_model_version_id = ANY(%(versions)s::bigint[])) ORDER BY 1"
                         + (" FOR UPDATE OF d" if wait else ""), {**ids, "undecided": UNDECIDED_DATASET})
    if not whole:
        return bool(used)
    kept = False
    for dataset_id in used:
        versions = _column(conn, "SELECT aid_version_id FROM dataset_version WHERE aid_id = %(d)s ORDER BY 1" + wait,
                           {"d": dataset_id})
        params = {**ids, "d": dataset_id, "dv": versions, "dv_text": [str(v) for v in versions]}
        shared = conn.execute(
            "SELECT EXISTS (SELECT 1 FROM aas_composition WHERE ai_dataset_id = %(d)s AND aas_composition_id <> ALL(%(comps)s::bigint[]))"
            " OR EXISTS (SELECT 1 FROM model_version WHERE ai_model_version_id <> ALL(%(versions)s::bigint[])"
            "  AND details -> '_registry' ->> 'dataset_version_id' = ANY(%(dv_text)s::text[]))"
            " OR EXISTS (SELECT 1 FROM train_run WHERE aid_version_id = ANY(%(dv)s::bigint[]) AND train_run_id <> ALL(%(runs)s::bigint[]))"
            " OR EXISTS (SELECT 1 FROM inference_job WHERE aid_version_id = ANY(%(dv)s::bigint[])"
            "  AND inference_job_id <> ALL(%(infer)s::bigint[]))", params).fetchone()[0]
        if shared:
            kept = True
        else:
            ids["datasets"].append(dataset_id)
            ids["dversions"] += versions
    return kept


# 객체 행 후보: 지우는 행이 가리키는 것. AASX 객체는 번호로 안 적혀 model_version 의 aasx_sha256 으로 찾는다.
_CANDIDATES = """
SELECT o FROM (
  SELECT storage_object_id AS o FROM model_version WHERE ai_model_version_id = ANY(%(versions)s::bigint[])
  UNION SELECT s.storage_object_id FROM model_version v
    JOIN storage_object b ON b.storage_object_id = v.storage_object_id
    JOIN storage_object s ON s.bucket_name = b.bucket_name AND s.object_key = 'sha256/' || (v.details -> '_registry' ->> 'aasx_sha256')
    WHERE v.ai_model_version_id = ANY(%(versions)s::bigint[])
  UNION SELECT storage_object_id FROM dataset_version WHERE aid_version_id = ANY(%(dversions)s::bigint[])
  UNION SELECT storage_object_id FROM legacy_dataset WHERE legacy_dataset_id = ANY(%(legacy)s::bigint[])
  UNION SELECT storage_object_id FROM ai_ready_dataset WHERE ai_ready_dataset_id = ANY(%(ready)s::bigint[])
  UNION SELECT checkpoint_storage_object_id FROM train_run WHERE train_run_id = ANY(%(runs)s::bigint[])
  UNION SELECT bundle_storage_object_id FROM train_result WHERE train_run_id = ANY(%(runs)s::bigint[])
  UNION SELECT aasx_storage_object_id FROM train_result WHERE train_run_id = ANY(%(runs)s::bigint[])
  UNION SELECT input_storage_object_id FROM inference_job WHERE inference_job_id = ANY(%(infer)s::bigint[])
  UNION SELECT log_storage_object_id FROM inference_job WHERE inference_job_id = ANY(%(infer)s::bigint[])
  UNION SELECT output_storage_object_id FROM inference_result WHERE inference_result_id = ANY(%(iresults)s::bigint[])
) found WHERE o IS NOT NULL ORDER BY o
"""
# 후보 중 남는 행이 아무도 가리키지 않는 것만. hub 표의 칸은 ON DELETE SET NULL 이라 지우면 Hub 행이 조용히 바뀐다 — 남긴다.
_ORPHANS = """
SELECT o.storage_object_id FROM storage_object o WHERE o.storage_object_id = ANY(%(candidates)s::bigint[])
 AND NOT EXISTS (SELECT 1 FROM model_version x WHERE x.storage_object_id = o.storage_object_id
                 AND x.ai_model_version_id <> ALL(%(versions)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM model_version x WHERE x.details -> '_registry' ->> 'aasx_sha256' = o.content_hash
                 AND o.object_key = 'sha256/' || o.content_hash AND x.ai_model_version_id <> ALL(%(versions)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM dataset_version x WHERE x.storage_object_id = o.storage_object_id
                 AND x.aid_version_id <> ALL(%(dversions)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM legacy_dataset x WHERE x.storage_object_id = o.storage_object_id
                 AND x.legacy_dataset_id <> ALL(%(legacy)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM ai_ready_dataset x WHERE x.storage_object_id = o.storage_object_id
                 AND x.ai_ready_dataset_id <> ALL(%(ready)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM train_run x WHERE x.checkpoint_storage_object_id = o.storage_object_id
                 AND x.train_run_id <> ALL(%(runs)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM train_result x WHERE (x.bundle_storage_object_id = o.storage_object_id
                 OR x.aasx_storage_object_id = o.storage_object_id) AND x.train_run_id <> ALL(%(runs)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM inference_job x WHERE (x.input_storage_object_id = o.storage_object_id
                 OR x.log_storage_object_id = o.storage_object_id) AND x.inference_job_id <> ALL(%(infer)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM inference_result x WHERE x.output_storage_object_id = o.storage_object_id
                 AND x.inference_result_id <> ALL(%(iresults)s::bigint[]))
 AND NOT EXISTS (SELECT 1 FROM hub_aas_instance h WHERE h.aasx_storage_object_id = o.storage_object_id)
 ORDER BY 1
"""


def _objects(conn: psycopg.Connection, ids: dict, wait: str) -> None:
    candidates = _column(conn, _CANDIDATES, ids)
    if wait:  # 확인 전에 잠근다 — 그 사이 다른 등록이 이 행을 가리키지 못하게
        conn.execute("SELECT 1 FROM storage_object WHERE storage_object_id = ANY(%s::bigint[]) ORDER BY storage_object_id"
                     " FOR UPDATE", (candidates,))
    ids["objects"] = _column(conn, _ORPHANS, {**ids, "candidates": candidates})


def _blockers(conn: psycopg.Connection, ids: dict, nowait: str) -> list[Blocker]:
    found: list[Blocker] = []

    def add(code: str, message: str, query: str) -> None:
        items = [str(r[0]) for r in conn.execute(query, ids).fetchall()]
        if items:
            found.append(Blocker(code, message, tuple(items)))

    add("child_versions", "이 버전에서 학습으로 만든 모델 버전이 있다. 그 버전을 먼저 지운다",
        "SELECT t.produced_model_version_id || ' · ' || m.name FROM train_result t"
        " JOIN model_version v ON v.ai_model_version_id = t.produced_model_version_id"
        " JOIN ai_model m ON m.ai_model_id = v.ai_model_id"
        " WHERE t.train_run_id = ANY(%(runs)s::bigint[]) AND t.produced_model_version_id <> ALL(%(versions)s::bigint[])"
        " ORDER BY t.produced_model_version_id")
    add("prep_running", "업로드 검사(준비) 작업이 대기 중이거나 도는 중이다",
        "SELECT prep_job_id FROM prep_job WHERE prep_job_id = ANY(%(prep)s::bigint[]) AND status IN ('queued','running') ORDER BY 1")
    add("agent_running", "서버 작업(이미지 만들기 · 시험 실행)이 대기 중이거나 도는 중이다",
        "SELECT prep_job_id FROM agent_task WHERE prep_job_id = ANY(%(prep)s::bigint[]) AND state IN ('queued','running')"
        " ORDER BY 1" + nowait)
    add("train_running", "학습이 대기 중이거나 도는 중이다",
        "SELECT train_run_id FROM train_run WHERE train_run_id = ANY(%(runs)s::bigint[]) AND status IN ('queued','running') ORDER BY 1")
    add("inference_running", "추론이 대기 중이거나 도는 중이다",
        "SELECT inference_job_id FROM inference_job WHERE inference_job_id = ANY(%(infer)s::bigint[])"
        " AND status IN ('queued','starting','running') ORDER BY 1")
    serving = conn.execute("SELECT ai_model_version_id, state FROM model_serving"
                           " WHERE ai_model_version_id = ANY(%(versions)s::bigint[]) ORDER BY 1" + nowait, ids).fetchall()
    # failed 는 막지 않는다: 에이전트가 띄우지 않고, 다시 켜기 전에는 off 로 돌아가지 않아 막으면 영영 못 지운다
    on = tuple(str(v) for v, state in serving if state in ("waking", "on", "sleeping"))
    if on:
        found.append(Blocker("serving_on", "서빙(추론 모델)이 켜져 있다. 끈 뒤에 지운다", on))
    add("slot_held", "작업 자리를 쥔 작업이 있다",
        "SELECT held_by_kind || ' ' || held_by_job_id FROM job_slot WHERE (held_by_kind = 'prep' AND held_by_job_id = ANY(%(prep)s::bigint[]))"
        " OR (held_by_kind = 'train' AND held_by_job_id = ANY(%(runs)s::bigint[]))"
        " OR (held_by_kind = 'inference' AND held_by_job_id = ANY(%(infer)s::bigint[])) ORDER BY job_slot_id" + nowait)
    add("hub_reference", "Hub 목록 표가 이 짝을 가리킨다(Hub 표는 바꾸지 않는다)",
        "SELECT hub_instance_key FROM hub_aas_instance WHERE ingested_aas_instance_id = ANY(%(instances)s::bigint[]) ORDER BY 1")
    add("ready_data_in_use", "이 버전이 만든 학습 데이터를 다른 학습 · 추론이 쓴다",
        "SELECT 'train ' || train_run_id FROM train_run WHERE ai_ready_dataset_id = ANY(%(ready)s::bigint[])"
        "  AND train_run_id <> ALL(%(runs)s::bigint[])"
        " UNION ALL SELECT 'inference ' || inference_job_id FROM inference_job WHERE ai_ready_dataset_id = ANY(%(ready)s::bigint[])"
        "  AND inference_job_id <> ALL(%(infer)s::bigint[])")
    return found


def _restore_sql(conn: psycopg.Connection, p: Plan, actor_id: int, request_id: str) -> str:
    """지우는 행을 그대로 다시 넣는 SQL. 정체성 열은 같은 번호로(overriding system value), 생성 열은 뺀다.
    ai_model · ai_dataset 의 current_* 는 비워 넣고 끝에서 되돌린다."""
    schema = conn.execute("SELECT current_schema()").fetchone()[0]
    lines = [
        "-- AI 페어 삭제 되살림(registry 0254). 되살리기: psql -v ON_ERROR_STOP=1 -f 이 파일",
        f"-- 만든 때 {datetime.now(timezone.utc).isoformat(timespec='seconds')} · 행위자 {actor_id}"
        f" · 모델 버전 {p.version_id} · 요청 {request_id}",
        f"-- 계획 지문 {p.fingerprint}",
        "-- 표별 행 수: " + ", ".join(f"{t} {n}" for t, n in p.counts.items()),
        "-- 객체 저장소 파일은 지우지 않았다. 행을 지운 객체(버킷 열쇠 크기 지문):",
    ]
    for bucket, key, size, digest in conn.execute(
            "SELECT bucket_name, object_key, size_bytes, content_hash FROM storage_object"
            " WHERE storage_object_id = ANY(%(objects)s::bigint[]) ORDER BY 1, 2", p.ids).fetchall():
        lines.append(f"--   {json.dumps([bucket, key, size, digest])}")
    lines += ["begin;", f'set local search_path = "{schema}";']
    for table, _key, where in reversed(DELETE_ORDER):
        if table not in p.rows:
            continue
        columns = conn.execute(
            "SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FROM pg_attribute"
            " WHERE attrelid = %s::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''",
            (table,)).fetchone()[0]
        current = {"ai_model": "current_model_version_id", "ai_dataset": "current_dataset_version_id"}.get(table)
        row = f"jsonb_set(to_jsonb(x), '{{{current}}}', 'null')::text" if current else "row_to_json(x)::text"
        statement = f"insert into {table} ({columns}) overriding system value select {columns} from json_populate_record(null::{table}, "
        literals = conn.execute(
            f"SELECT quote_literal({row}) FROM {table} x WHERE {where} ORDER BY 1", p.ids).fetchall()
        lines += [f"{statement}{literal});" for (literal,) in literals]
    for model_id, current_id in conn.execute(
            "SELECT m.ai_model_id, m.current_model_version_id FROM ai_model m WHERE m.ai_model_id IN"
            " (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = ANY(%(versions)s::bigint[])) ORDER BY 1",
            p.ids).fetchall():
        lines.append(f"update ai_model set current_model_version_id = {_sql_int(current_id)} where ai_model_id = {model_id};")
    for dataset_id, current_id in conn.execute(
            "SELECT ai_dataset_id, current_dataset_version_id FROM ai_dataset"
            " WHERE ai_dataset_id = ANY(%(datasets)s::bigint[]) ORDER BY 1", p.ids).fetchall():
        lines.append(f"update ai_dataset set current_dataset_version_id = {_sql_int(current_id)} where ai_dataset_id = {dataset_id};")
    for result_id, produced in p.unlinked:
        lines.append(f"update train_result set produced_model_version_id = {produced} where train_result_id = {result_id};")
    lines.append("commit;")
    return "\n".join(lines) + "\n"


def _sql_int(value: int | None) -> str:
    return "null" if value is None else str(int(value))


def _write_file(directory: str, name: str, text: str) -> str:
    """임시 이름으로 쓰고 fsync 한 뒤 이름을 바꾼다(반쯤 쓴 파일이 남지 않게). 주인만 읽는다(AAS 내용이 들어 있다)."""
    path, tmp = os.path.join(directory, name), os.path.join(directory, name + ".part")
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        if os.name == "posix":
            dir_fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
    except OSError:
        for left in (tmp, path):
            if os.path.exists(left):
                os.unlink(left)
        raise
    return path


def execute(conn: psycopg.Connection, version_id: int, fingerprint: str, actor_id: int, restore_dir: str) -> Result:
    """한 트랜잭션: 잠그며 다시 세기 → 지문 비교 → 가드 → 되살림 파일 → 지우기 → 감사 → 커밋. 파일을 못 쓰면 아무것도 안 지운다.
    conn 은 트랜잭션 밖의 연결이어야 한다."""
    path, committing = None, False
    try:
        with conn.transaction():
            conn.execute("SET LOCAL lock_timeout = '5s'")
            p = plan(conn, version_id, lock=True)
            if p.fingerprint != fingerprint:
                raise RegistrationError(409, "registration.delete_plan_changed", "미리보기 뒤에 내용이 바뀌었다. 다시 확인한다")
            if p.blockers:
                raise RegistrationError(409, "registration.delete_blocked", p.blockers[0].message,
                                        reason=p.blockers[0].code)
            rid = current_request_id()
            rid = str(uuid.uuid4()) if rid == "-" else rid
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            name = f"delete-version-{version_id}-{stamp}-{rid[:36]}.sql"
            text = _restore_sql(conn, p, actor_id, rid)
            try:
                path = _write_file(restore_dir, name, text)
            except OSError as exc:
                log.error("되살림 파일 쓰기 실패: %s", type(exc).__name__)
                raise RegistrationError(503, "registration.restore_unwritable",
                                        "되살림 파일을 쓰지 못해 지우지 않았다") from None
            for result_id, _produced in p.unlinked:
                conn.execute("UPDATE train_result SET produced_model_version_id = NULL WHERE train_result_id = %s", (result_id,))
            if not p.whole_pair:
                conn.execute("UPDATE ai_model SET current_model_version_id = %s WHERE current_model_version_id = %s",
                             (p.current_after, version_id))
            for table, _key, where in DELETE_ORDER:
                expected = len(p.rows.get(table, ()))
                deleted = conn.execute(f"DELETE FROM {table} WHERE {where}", p.ids).rowcount
                if deleted != expected:  # 세어 둔 것과 다르면 되살림 파일이 모자란다 — 통째로 되돌린다
                    log.error("삭제 행 수 어긋남: %s %s≠%s", table, deleted, expected)
                    raise RegistrationError(409, "registration.delete_plan_changed", "지우는 사이 내용이 바뀌었다. 다시 확인한다")
            write_audit(conn, actor_id=actor_id, action=AUDIT_ACTION, target_table="model_version", target_id=version_id,
                        detail=p.pair_ids)
            committing = True
    except BaseException:
        # 커밋 전에 되돌린 삭제의 파일은 치운다. 커밋 중에 끊기면 지워졌을 수 있으므로 남긴다
        if path is not None and not committing and os.path.exists(path):
            os.unlink(path)
        raise
    return Result(version_id, p.whole_pair, p.counts, os.path.basename(path))


def _require_admin(conn: psycopg.Connection, actor_id: int) -> None:
    row = conn.execute("SELECT role FROM app_user WHERE app_user_id = %s", (actor_id,)).fetchone()
    if row is None or row[0] != ADMIN_ROLE:
        raise RegistrationError(403, "registration.admin_only", "관리자만 지울 수 있다")


def _run(db_url: str, work):
    """연결 하나를 열어 work(conn)을 돈다. DB 오류는 서비스 오류로 바꾼다(메시지에 접속 문자열 · 행 내용 없음)."""
    try:
        with psycopg.connect(db_url, connect_timeout=5, autocommit=True) as conn:
            return work(conn)
    except (psycopg.errors.LockNotAvailable, psycopg.errors.DeadlockDetected):
        raise RegistrationError(409, "registration.delete_busy", "작업이 도는 중이라 지금은 지울 수 없다. 잠시 뒤 다시 한다") from None
    except psycopg.errors.ForeignKeyViolation as exc:
        log.error("삭제 FK 위반: %s", exc.diag.constraint_name)
        raise RegistrationError(409, "registration.delete_plan_changed", "지우는 사이 내용이 바뀌었다. 다시 확인한다") from None
    except psycopg.OperationalError as exc:
        log.error("삭제 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("삭제 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 작업에 실패했다") from None


def delete_plan(db_url: str, version_id: int, actor_id: int) -> dict:
    def work(conn: psycopg.Connection) -> dict:
        _require_admin(conn, actor_id)
        with conn.transaction():
            return plan(conn, version_id).body()

    return _run(db_url, work)


def delete_pair(db_url: str, version_id: int, fingerprint: str, actor_id: int, restore_dir: str | None) -> dict:
    def work(conn: psycopg.Connection) -> dict:
        _require_admin(conn, actor_id)
        if not restore_dir or not os.path.isdir(restore_dir):
            raise RegistrationError(503, "registration.restore_dir_missing", "되살림 파일 자리가 설정되지 않아 지울 수 없다")
        return execute(conn, version_id, fingerprint, actor_id, restore_dir).body()

    return _run(db_url, work)
