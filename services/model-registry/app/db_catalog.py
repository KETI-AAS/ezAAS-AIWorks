# 목록 · 상세 화면용 읽기 길(모델 · 데이터셋 · 짝 · 판 · AAS json). 쓰기 0 — 연결 자체를 읽기 전용으로 연다.
# 이 파일과 db.py · db_read.py · db_contract.py · db_hub.py 만 psycopg 를 가져온다. 모양 만들기(순수)는 catalog_view.py.
# 한 모델 = ai_model 한 줄, 그 모델의 마지막 판(번호가 큰 판)을 대표로 읽는다. 짝 = aas_composition 한 줄 · AAS 는 aas_instance(있으면).
import logging
from typing import Any

import psycopg
from psycopg.rows import dict_row

from .db import UNDECIDED_DATASET
from .errors import RegistrationError

log = logging.getLogger("model-registry")
_READ_ONLY = "-c default_transaction_read_only=on"

# 화면에 보일 데이터셋 이름(0283). 학습이 만든 판의 AAS 는 데이터셋 이름이 엔진이 쓴 urn 이라 ai_dataset.name 이 urn 이다 —
# 그 데이터셋에 묶인(지우지 않은) 모델의 학습 결과 판이 쓴 데이터(train_run.ai_ready_dataset_id)의 이름이 있으면 그것을 보인다(_LINEAGE 와 같은 외래 키 길).
# 저장값은 바꾸지 않는다. 학습 판이 아닌 등록 · 학습이 ai_ready 데이터가 아닌 판(aid_version_id) · 이름이 빈 것은 줄이 없어 ai_dataset.name 그대로다.
# 같은 데이터셋에 학습 판이 여럿이면 판 번호가 가장 작은 것 하나(LIMIT 1) — 목록 · 짝 · 상세가 같은 이름을 본다. 찾기(_FIND)는 저장된 이름을 본다.
_SHOWN_NAME = """
LEFT JOIN LATERAL (SELECT a.name FROM aas_composition tc
                   JOIN ai_model tm ON tm.ai_model_id = tc.ai_model_id AND tm.deleted_at IS NULL
                   JOIN model_version tv ON tv.ai_model_id = tc.ai_model_id
                   JOIN train_result tt ON tt.produced_model_version_id = tv.ai_model_version_id
                   JOIN train_run tr ON tr.train_run_id = tt.train_run_id
                   JOIN ai_ready_dataset a ON a.ai_ready_dataset_id = tr.ai_ready_dataset_id AND a.name IS NOT NULL
                   WHERE tc.ai_dataset_id = d.ai_dataset_id
                   ORDER BY tv.ai_model_version_id LIMIT 1) tn ON true
"""


# 화면에 보일 데이터셋 제목(0296 · 사람 12-10 「2단계 제목 우선 · urn 은 작은 글자로 곁에」). 등록 2단계 제목은 새 모델 판의
# details._registry.dataset_title 에만 있다(register.with_dataset_title · 학습 결과 판은 이어받기가 옮김). 저장된 이름은 바꾸지 않는다 —
# 응답의 name 은 그대로, 제목은 따로 tt.title 로 낸다. 이 데이터셋 판에 묶인(details._registry.dataset_version_id) 판 중 제목이 있는 가장 새 판의 것.
# 짝 · 모델 줄(_PAIRS_OF · _MODEL)은 그 짝의 모델 판에서만(판마다 그 판의 제목), 데이터셋 줄(_DATASET)은 지우지 않은 모든 모델에서(가장 새 제목).
_TITLE_OF_PAIR = """
LEFT JOIN LATERAL (SELECT tv2.details -> '_registry' ->> 'dataset_title' AS title FROM model_version tv2
                   JOIN dataset_version tdv ON tdv.aid_version_id::text = tv2.details -> '_registry' ->> 'dataset_version_id'
                   WHERE tv2.ai_model_id = c.ai_model_id AND tdv.aid_id = d.ai_dataset_id
                     AND btrim(COALESCE(tv2.details -> '_registry' ->> 'dataset_title', '')) <> ''
                   ORDER BY tv2.ai_model_version_id DESC LIMIT 1) tt ON true
"""
_TITLE_OF_DATASET = """
LEFT JOIN LATERAL (SELECT tv2.details -> '_registry' ->> 'dataset_title' AS title FROM aas_composition tc2
                   JOIN ai_model tm2 ON tm2.ai_model_id = tc2.ai_model_id AND tm2.deleted_at IS NULL
                   JOIN model_version tv2 ON tv2.ai_model_id = tc2.ai_model_id
                   JOIN dataset_version tdv ON tdv.aid_version_id::text = tv2.details -> '_registry' ->> 'dataset_version_id'
                   WHERE tc2.ai_dataset_id = d.ai_dataset_id AND tdv.aid_id = d.ai_dataset_id
                     AND btrim(COALESCE(tv2.details -> '_registry' ->> 'dataset_title', '')) <> ''
                   ORDER BY tv2.ai_model_version_id DESC LIMIT 1) tt ON true
"""
# 데이터셋 줄의 출처(0297 · walk 발견 p). 학습 결과 등록은 엔진 AAS 의 데이터셋 urn 으로 새 ai_dataset 을 만들고, 화면 이름(0283) · 제목(0296)은
# 원래 데이터셋과 같아진다 — 줄을 가를 칸. 이 데이터셋의 어느 판에든 묶인(details._registry.dataset_version_id) 모델 판이 학습 결과
# (train_result.produced_model_version_id)이면 그 학습들을 모은다. 판 단위로 본다(_TITLE_OF_DATASET 과 같은 묶기 길). 지운 모델의 학습도
# 세고 이름만 비운다 — 모델을 지웠다고 「올린 데이터」 가 되지 않는다. 원본 데이터셋은 그 학습이 읽은 데이터의 등록 판이 묶인 데이터셋
# (ai_ready 사슬: dataset_build.ai_model_version_id → 그 판의 dataset_version_id, 아니면 train_run.aid_version_id)이고 자기 자신은 뺀다.
_ORIGIN_OF_DATASET = """
LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('train_run_id', r.train_run_id, 'ai_model_id', ov.ai_model_id,
                                                       'model_name', om.name, 'ai_model_version_id', ov.ai_model_version_id)
                                    ORDER BY r.train_run_id, ov.ai_model_version_id) AS runs,
                          (array_agg(COALESCE(sdv.aid_id, rdv.aid_id) ORDER BY r.train_run_id)
                             FILTER (WHERE COALESCE(sdv.aid_id, rdv.aid_id) IS NOT NULL
                                       AND COALESCE(sdv.aid_id, rdv.aid_id) <> d.ai_dataset_id))[1] AS source_id
                   FROM dataset_version odv
                   JOIN model_version ov ON ov.details -> '_registry' ->> 'dataset_version_id' = odv.aid_version_id::text
                   JOIN train_result ot ON ot.produced_model_version_id = ov.ai_model_version_id
                   JOIN train_run r ON r.train_run_id = ot.train_run_id
                   LEFT JOIN ai_model om ON om.ai_model_id = ov.ai_model_id AND om.deleted_at IS NULL
                   LEFT JOIN ai_ready_dataset sa ON sa.ai_ready_dataset_id = r.ai_ready_dataset_id
                   LEFT JOIN dataset_build sb ON sb.dataset_build_id = sa.dataset_build_id
                   LEFT JOIN model_version sv ON sv.ai_model_version_id = sb.ai_model_version_id
                   LEFT JOIN dataset_version sdv ON sdv.aid_version_id::text = sv.details -> '_registry' ->> 'dataset_version_id'
                   LEFT JOIN dataset_version rdv ON rdv.aid_version_id = r.aid_version_id
                   WHERE odv.aid_id = d.ai_dataset_id) og ON true
"""


def _shown(sql: str, *, per_pair: bool = True) -> str:
    """{SHOWN} 자리에 _SHOWN_NAME 과 제목 덩이(짝 단위 또는 데이터셋 단위)를 끼운다(SQL 의 다른 글자는 건드리지 않는다)."""
    assert sql.count("{SHOWN}") == 1
    return sql.replace("{SHOWN}", _SHOWN_NAME + (_TITLE_OF_PAIR if per_pair else _TITLE_OF_DATASET))
# 모델 한 줄 + 마지막 판 + 가장 새 짝(데이터셋 · AAS) + 마지막 판의 준비 상태. 짝 · AAS · 준비 상태는 없을 수 있다(LEFT).
# 명판 칸(프레임워크 · 파일 확장자 · 언어 · 알고리즘 · 출력 설명)은 처음 등록한 판(번호가 가장 작은 판)에 있고, 학습으로 늘어난 판에는 없을 수 있어 첫 판 값도 함께 읽는다.
_MODEL = _shown("""
SELECT m.ai_model_id, m.name, m.task_type, m.license, m.description, m.tags, m.created_at,
       (SELECT min(v.ai_model_version_id) FROM model_version v WHERE v.ai_model_id = m.ai_model_id) AS first_version_id,
       (SELECT count(*) FROM model_version v WHERE v.ai_model_id = m.ai_model_id) AS version_count,
       lv.ai_model_version_id AS latest_version_id, lv.version, lv.created_at AS version_created_at,
       lv.training_results, lv.details, lv.kind_of_learning, lv.inputs, lv.outputs,
       fv.details AS first_details, fv.kind_of_learning AS first_kol, fv.outputs AS first_outputs,
       fv.inputs AS first_inputs, lv.ai_type_specific_information AS ai_type, fv.ai_type_specific_information AS first_ai_type,
       c.aas_composition_id, d.ai_dataset_id, COALESCE(tn.name, d.name) AS dataset_name, tt.title AS dataset_title, ai.aas_identifier, ai.version_label AS aas_version_label,
       ss.readiness_state, ss.modality, ss.problem_type, ss.output_contract ->> 'answer_check' AS answer_check,
       fs.framework_detected AS file_framework, (fs.model_file_spec_id IS NOT NULL) AS file_checked,
       -- 마지막 판이 학습으로 생긴 판인가(0284 · 학습 표는 AI 엔진 것이라 읽기만) — 그 판의 도구 칸은 AAS 가 아니라 학습이 적은 값
       EXISTS (SELECT 1 FROM train_result tr WHERE tr.produced_model_version_id = lv.ai_model_version_id) AS latest_trained,
       mo.bucket_name AS model_bucket, mo.object_key AS model_key, mo.file_name AS model_file_name, mo.size_bytes AS model_file_size
FROM ai_model m
LEFT JOIN LATERAL (SELECT v.* FROM model_version v WHERE v.ai_model_id = m.ai_model_id
                   ORDER BY v.ai_model_version_id DESC LIMIT 1) lv ON true
-- 마지막 판의 모델 묶음 객체(0270 · v1 상세의 저장 경로 · 크기). 비워진 객체는 없는 것으로 본다
LEFT JOIN storage_object mo ON mo.storage_object_id = lv.storage_object_id AND mo.purged_at IS NULL
LEFT JOIN LATERAL (SELECT v.details, v.kind_of_learning, v.inputs, v.outputs, v.ai_type_specific_information FROM model_version v WHERE v.ai_model_id = m.ai_model_id
                   ORDER BY v.ai_model_version_id ASC LIMIT 1) fv ON true
LEFT JOIN LATERAL (SELECT c2.* FROM aas_composition c2 WHERE c2.ai_model_id = m.ai_model_id
                   ORDER BY c2.aas_composition_id DESC LIMIT 1) c ON true
LEFT JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id
{SHOWN}
LEFT JOIN aas_instance ai ON ai.aas_composition_id = c.aas_composition_id
LEFT JOIN LATERAL (SELECT s.* FROM serving_spec s WHERE s.ai_model_version_id = lv.ai_model_version_id
                   ORDER BY s.serving_spec_id DESC LIMIT 1) ss ON true
-- 엔진이 마지막 판의 모델 파일에서 읽은 것(0284 · 판마다 한 줄 · 엔진 표라 읽기만). 준비 전 · 실패 · 확인 필요면 없다
LEFT JOIN model_file_spec fs ON fs.ai_model_version_id = lv.ai_model_version_id
WHERE m.deleted_at IS NULL
""")
# 판마다 모델 파일 · 묶인 데이터셋 파일(0221). 파일이 없는 판(옛 등록 · 학습으로 늘어난 판)은 LEFT JOIN 이라 칸이 비고, 데이터셋 판은 글로 견준다(_REGISTRATIONS_OF_DATASET 과 같은 꼴).
_VERSIONS = """
SELECT v.ai_model_version_id, v.version, v.created_at, v.training_results, v.details, v.kind_of_learning,
       v.ai_type_specific_information AS ai_type,
       mo.file_name AS model_file_name, mo.size_bytes AS model_file_size, mo.content_hash AS model_file_sha256,
       dso.file_name AS dataset_file_name, dso.size_bytes AS dataset_file_size, dso.content_hash AS dataset_file_sha256,
       dso.object_type AS dataset_file_format
FROM model_version v
LEFT JOIN storage_object mo ON mo.storage_object_id = v.storage_object_id
LEFT JOIN dataset_version dv ON dv.aid_version_id::text = v.details -> '_registry' ->> 'dataset_version_id'
LEFT JOIN storage_object dso ON dso.storage_object_id = dv.storage_object_id
WHERE v.ai_model_id = %s ORDER BY v.ai_model_version_id DESC
"""
# 모델 · 데이터셋 상세가 붙이는 짝 목록(AAS 는 있으면). aas_json 은 가장 새 것 하나만 따로 읽는다.
_PAIRS_OF = _shown("""
SELECT c.aas_composition_id, c.ai_model_id, m.name AS model_name, c.ai_dataset_id, COALESCE(tn.name, d.name) AS dataset_name,
       tt.title AS dataset_title,
       ai.aas_identifier, ai.version_label AS aas_version_label, c.created_at,
       (SELECT max(v.ai_model_version_id) FROM model_version v WHERE v.ai_model_id = c.ai_model_id) AS ai_model_version_id
FROM aas_composition c
JOIN ai_model m ON m.ai_model_id = c.ai_model_id AND m.deleted_at IS NULL
JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id AND d.deleted_at IS NULL
{SHOWN}
LEFT JOIN aas_instance ai ON ai.aas_composition_id = c.aas_composition_id
""")
# 이 모델의 판 중 학습이 만든 것의 계보(0233): 학습 작업 · 원래 모델 판 · 학습 데이터셋. 학습 표는 AI 엔진 것이라 읽기만 한다.
# 원래 모델이 없는 학습(처음부터)은 base 칸이 비고, 지운 모델은 이름만 비운다.
_LINEAGE = """
SELECT t.produced_model_version_id AS ai_model_version_id, r.train_run_id, r.base_ai_model_version_id,
       bm.name AS base_model_name, r.ai_ready_dataset_id, COALESCE(a.name, d.name) AS dataset_name,
       r.created_by_app_user_id AS trained_by
FROM model_version v
JOIN train_result t ON t.produced_model_version_id = v.ai_model_version_id
JOIN train_run r ON r.train_run_id = t.train_run_id
LEFT JOIN model_version bv ON bv.ai_model_version_id = r.base_ai_model_version_id
LEFT JOIN ai_model bm ON bm.ai_model_id = bv.ai_model_id AND bm.deleted_at IS NULL
LEFT JOIN ai_ready_dataset a ON a.ai_ready_dataset_id = r.ai_ready_dataset_id
LEFT JOIN dataset_version dv ON dv.aid_version_id = r.aid_version_id
LEFT JOIN ai_dataset d ON d.ai_dataset_id = dv.aid_id
WHERE v.ai_model_id = %s ORDER BY t.produced_model_version_id DESC
"""
# 판마다 바탕 모델 계보(0259): 시작 판 → train_result → train_run.base_ai_model_version_id → … 를 거슬러 센다. 뿌리는 저장하지 않는다.
# 위 칸이 없는 판이 뿌리(맨 위)다. 지나온 판을 다시 만나거나 50 단을 넘으면 멈춘다 — 그 판은 학습 결과인데 위로 못 간 것이라 끊김으로 본다(catalog_view).
# 지운 모델(deleted_at)의 판도 지나가고 이름만 비운다. 바탕 모델 이름은 판의 AITypeSpecificInformation 에서 순수 함수가 읽는다(시작 판 · 뿌리 판 둘을 싣는다).
_ANCESTRY = """
WITH RECURSIVE up AS (
    SELECT v.ai_model_version_id AS start_id, v.ai_model_version_id AS cur_id, 1 AS depth, ARRAY[v.ai_model_version_id] AS seen
    FROM model_version v WHERE v.ai_model_id = ANY(%s)
  UNION ALL
    SELECT up.start_id, r.base_ai_model_version_id, up.depth + 1, up.seen || r.base_ai_model_version_id
    FROM up
    JOIN train_result t ON t.produced_model_version_id = up.cur_id
    JOIN train_run r ON r.train_run_id = t.train_run_id
    WHERE r.base_ai_model_version_id IS NOT NULL AND r.base_ai_model_version_id <> ALL (up.seen) AND up.depth < 50
)
SELECT top.start_id AS ai_model_version_id, sv.ai_model_id, top.depth AS generation,
       sv.ai_type_specific_information AS own_ai_type, sv.details -> '_registry' -> 'base_model' AS own_answer,
       p.cur_id AS parent_id, pm.name AS parent_name,
       top.cur_id AS root_id, rm.name AS root_name, rv.ai_model_version_id IS NOT NULL AS root_found,
       rv.ai_type_specific_information AS root_ai_type, rv.details -> '_registry' -> 'base_model' AS root_answer,
       rt.train_result_id IS NOT NULL AS root_trained, rt.base_ai_model_version_id AS root_base_id
FROM (SELECT DISTINCT ON (start_id) start_id, cur_id, depth FROM up ORDER BY start_id, depth DESC) top
JOIN model_version sv ON sv.ai_model_version_id = top.start_id
LEFT JOIN up p ON p.start_id = top.start_id AND p.depth = 2
LEFT JOIN model_version pv ON pv.ai_model_version_id = p.cur_id
LEFT JOIN ai_model pm ON pm.ai_model_id = pv.ai_model_id AND pm.deleted_at IS NULL
LEFT JOIN model_version rv ON rv.ai_model_version_id = top.cur_id
LEFT JOIN ai_model rm ON rm.ai_model_id = rv.ai_model_id AND rm.deleted_at IS NULL
LEFT JOIN LATERAL (SELECT t.train_result_id, r.base_ai_model_version_id FROM train_result t
                   JOIN train_run r ON r.train_run_id = t.train_run_id
                   WHERE t.produced_model_version_id = top.cur_id LIMIT 1) rt ON true
ORDER BY top.start_id DESC
"""
_AAS_OF_PAIR = "SELECT aas_json FROM aas_instance WHERE aas_composition_id = %s"
# 모델 첫 판 details 중 공개 범위를 가르는 두 칸만(catalog_view.effective_visibility 가 읽는 꼴 그대로) — 큰 details 를 줄마다 싣지 않는다.
_VISIBILITY_OF = ("jsonb_build_object('_registry', jsonb_build_object('visibility', {f}.details -> '_registry' -> 'visibility',"
                  " 'dataset_card', {f}.details -> '_registry' -> 'dataset_card'))")
# 데이터셋 한 줄 + 대표 판(현재 판, 없으면 마지막 판). 판 메타의 학습 계약 거울(aiworks_train_contract)은 화면에 안 나가서 뺀다.
_DATASET = _shown("""
SELECT d.ai_dataset_id, COALESCE(tn.name, d.name) AS name, tt.title AS title, d.task_type, d.license, d.description, d.tags, d.created_at, d.product_aas_identifier,
       (SELECT count(*) FROM dataset_version x WHERE x.aid_id = d.ai_dataset_id) AS version_count,
       (SELECT count(*) FROM aas_composition c WHERE c.ai_dataset_id = d.ai_dataset_id) AS pair_count,
       dv.aid_version_id, dv.version, dv.storage, dv.created_at AS version_created_at, dv.size_information,
       dv.labeled, dv.contact_information, dv.boundary_conditions, (dv.metadata - 'aiworks_train_contract') AS metadata,
       COALESCE(dv.metadata -> '_registry' -> 'dataset_file', mf.summary) AS file_summary,
       og.runs AS origin_runs, og.source_id AS origin_source_id,
       bv.ai_model_version_id AS bound_version_id, bv.first_details AS bound_first_details
FROM ai_dataset d
{SHOWN}
""" + _ORIGIN_OF_DATASET + """LEFT JOIN LATERAL (SELECT v.* FROM dataset_version v WHERE v.aid_id = d.ai_dataset_id
                   ORDER BY (v.aid_version_id = d.current_dataset_version_id) DESC, v.aid_version_id DESC LIMIT 1) dv ON true
-- 데이터셋 판에 파일 요약(0234)이 없으면 그 판에 묶인 모델 판에서(첫 판이 거기에만 적었다). 같은 판은 같은 파일이라 가장 새 것 하나.
LEFT JOIN LATERAL (SELECT mv.details -> '_registry' -> 'dataset_file' AS summary FROM model_version mv
                   WHERE mv.details -> '_registry' ->> 'dataset_version_id' = dv.aid_version_id::text
                     AND jsonb_typeof(mv.details -> '_registry' -> 'dataset_file') = 'object'
                   ORDER BY mv.ai_model_version_id DESC LIMIT 1) mf ON true
-- 공개 범위(0304): 받기 등록 — _BOUND_VERSION 과 같은 고르기(대표 판에 묶인, 지우지 않은 모델의 가장 이른 판). 그 모델 첫 판의 공개 범위 두 칸만
-- 싣는다(받기 download_target 도 그 모델 첫 판 details 를 본다). 목록 · 상세가 이 한 줄로 받기가 막는 값을 보인다.
LEFT JOIN LATERAL (SELECT mv.ai_model_version_id, """ + _VISIBILITY_OF.format(f="fv") + """ AS first_details
                   FROM model_version mv
                   JOIN ai_model bm ON bm.ai_model_id = mv.ai_model_id AND bm.deleted_at IS NULL
                   JOIN LATERAL (SELECT f.details FROM model_version f WHERE f.ai_model_id = mv.ai_model_id
                                 ORDER BY f.ai_model_version_id LIMIT 1) fv ON true
                   WHERE mv.details -> '_registry' ->> 'dataset_version_id' = dv.aid_version_id::text
                   ORDER BY mv.ai_model_version_id LIMIT 1) bv ON true
WHERE d.deleted_at IS NULL AND d.product_aas_identifier <> %s
""", per_pair=False)
_DATASET_VERSIONS = """
SELECT dv.aid_version_id, dv.version, dv.created_at, dv.size_information, (dv.metadata - 'aiworks_train_contract') AS metadata,
       so.file_name, so.size_bytes AS file_size_bytes, mf.summary AS file_summary
FROM dataset_version dv
LEFT JOIN storage_object so ON so.storage_object_id = dv.storage_object_id
LEFT JOIN LATERAL (SELECT mv.details -> '_registry' -> 'dataset_file' AS summary FROM model_version mv
                   WHERE mv.details -> '_registry' ->> 'dataset_version_id' = dv.aid_version_id::text
                     AND jsonb_typeof(mv.details -> '_registry' -> 'dataset_file') = 'object'
                   ORDER BY mv.ai_model_version_id DESC LIMIT 1) mf ON true
WHERE dv.aid_id = %s ORDER BY dv.aid_version_id DESC
"""
# 대표 판의 파일 한 줄: 자리 · 이름 · 크기 · 꼴 · 처음 올린 때(0234). 파일 없는 판이면 줄이 없다.
# 올린 사용자는 싣지 않는다 — app_user 에는 이메일뿐이고, 이 응답은 로그인한 누구나 본다.
_DATASET_OBJECT = """
SELECT dv.storage AS uri, so.file_name, so.size_bytes, so.object_type, so.created_at
FROM dataset_version dv
JOIN storage_object so ON so.storage_object_id = dv.storage_object_id
WHERE dv.aid_version_id = %s
"""
# 이 데이터셋의 어느 판에든 묶인, 지우지 않은 모델의 등록마다 그 모델 첫 판의 공개 범위 두 칸(0304) — 등록마다 받기 값이 다른지 가른다.
# 같은 모델의 판이 여럿 묶여도 첫 판은 하나라 DISTINCT. 글로 견줘 jsonb 값이 숫자가 아닌 행이 있어도 깨지지 않는다.
_REGISTRATIONS_OF_DATASET = """
SELECT DISTINCT mv.ai_model_id, """ + _VISIBILITY_OF.format(f="fv") + """ AS first_details
FROM model_version mv
JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
JOIN dataset_version dv ON dv.aid_version_id::text = mv.details -> '_registry' ->> 'dataset_version_id'
JOIN LATERAL (SELECT f.details FROM model_version f WHERE f.ai_model_id = mv.ai_model_id ORDER BY f.ai_model_version_id LIMIT 1) fv ON true
WHERE dv.aid_id = %s
"""
# 대표 판에 묶인 등록(지우지 않은 모델의 가장 이른 판) — 그 판의 주석 파일 받기 주소에 쓴다(0258).
# 데이터셋 목록 · 상세의 공개 범위(_DATASET 의 bv 덩이)도 같은 고르기라, 받기의 공개 범위 확인과 화면이 같은 등록을 본다(0304 · 고르기 규칙은 사람 결정 전까지 그대로).
_BOUND_VERSION = """
SELECT mv.ai_model_version_id
FROM model_version mv
JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
WHERE mv.details -> '_registry' ->> 'dataset_version_id' = %s
ORDER BY mv.ai_model_version_id LIMIT 1
"""
_PAIR = _PAIRS_OF + " WHERE c.aas_composition_id = %s"
# 찾기: 이름 또는 태그 한 칸에 그 글이 들어 있으면(대소문자 안 가림). LIKE 가 아니라 position 이라 % · _ 는 글자 그대로다.
_FIND = (" AND (position(lower(%s) in lower({t}.name)) > 0"
         " OR EXISTS (SELECT 1 FROM unnest({t}.tags) AS x(tag) WHERE position(lower(%s) in lower(x.tag)) > 0))")
# 홈 숫자 타일: 목록 화면이 보이는 줄과 같은 조건으로 센다(지운 줄 · 「미정」 자리 데이터셋 · 그 짝은 뺀다). limit 과 상관없는 실제 수다.
_COUNTS = """
SELECT (SELECT count(*) FROM ai_model WHERE deleted_at IS NULL) AS models,
       (SELECT count(*) FROM ai_dataset WHERE deleted_at IS NULL AND product_aas_identifier <> %s) AS datasets,
       (SELECT count(*) FROM aas_composition c
        JOIN ai_model m ON m.ai_model_id = c.ai_model_id AND m.deleted_at IS NULL
        JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id AND d.deleted_at IS NULL AND d.product_aas_identifier <> %s) AS pairs
"""


def _connect(db_url: str):
    # 연결 시간 초과만 한 번 다시 붙는다(읽기 전용이라 다시 해도 같다). 11-28 시험 스택에서 목록 · 상세가 WSL 포트 넘김에
    # 5초 안에 못 붙어 503 을 두 번 냈고 몇 초 뒤엔 붙었다(같은 때 다른 새 연결은 됨) — 화면 첫 누름이 그 순간에 걸리지 않게.
    # 두 번째도 못 붙으면 그대로 503(registration.db_unavailable · 재시도 표시). 다른 연결 오류(거절 · 인증)는 다시 하지 않는다.
    try:
        return psycopg.connect(db_url, connect_timeout=5, options=_READ_ONLY, row_factory=dict_row)
    except psycopg.errors.ConnectionTimeout:
        log.warning("목록 읽기 DB 연결 시간 초과 — 한 번 다시 붙음")
        return psycopg.connect(db_url, connect_timeout=5, options=_READ_ONLY, row_factory=dict_row)


def _guard(fn):
    try:
        return fn()
    except psycopg.OperationalError as exc:
        log.error("목록 읽기 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("목록 읽기 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 읽기에 실패했다") from None


def _all(db_url: str, sql: str, params: tuple) -> list[dict[str, Any]]:
    def _read():
        with _connect(db_url) as conn:
            return conn.execute(sql, params).fetchall()

    return _guard(_read)


def list_models(db_url: str, limit: int, q: str | None = None) -> list[dict[str, Any]]:
    """모델 줄(마지막 판 · 가장 새 짝 포함)을 첫 판 번호가 큰 것부터 limit 개. q 가 있으면 이름 · 태그에 그 글이 든 줄만."""
    find, words = (_FIND.format(t="m"), (q, q)) if q else ("", ())

    def _read():
        with _connect(db_url) as conn:
            rows = conn.execute(_MODEL + find + " ORDER BY m.ai_model_id DESC LIMIT %s", (*words, limit)).fetchall()
            _attach_ancestry(conn, rows)
            return rows

    return _guard(_read)


def _attach_ancestry(conn, rows: list[dict[str, Any]]) -> None:
    """모델 줄마다 그 모델의 판 전부의 계보 줄(새 판부터)을 ancestry 칸에 붙인다. 목록 한 번에 거슬러 세기 한 번."""
    ids = [r["ai_model_id"] for r in rows]
    found: dict[int, list[dict[str, Any]]] = {}
    if ids:
        for a in conn.execute(_ANCESTRY, (ids,)).fetchall():
            found.setdefault(a["ai_model_id"], []).append(a)
    for r in rows:
        r["ancestry"] = found.get(r["ai_model_id"], [])


def get_model(db_url: str, version_id: int) -> dict[str, Any] | None:
    """판 번호 하나가 속한 모델의 상세: 모델 줄 + 판 목록 + 짝 목록 + 가장 새 AAS json. 없으면 None."""

    def _read():
        with _connect(db_url) as conn:
            model = conn.execute(
                _MODEL + " AND m.ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)",
                (version_id,)).fetchone()
            if model is None:
                return None
            mid = model["ai_model_id"]
            _attach_ancestry(conn, [model])
            versions = conn.execute(_VERSIONS, (mid,)).fetchall()
            pairs = conn.execute(_PAIRS_OF + " WHERE c.ai_model_id = %s ORDER BY c.aas_composition_id DESC", (mid,)).fetchall()
            lineage = conn.execute(_LINEAGE, (mid,)).fetchall()
            return {"model": model, "versions": versions, "pairs": pairs, "aas_json": _first_aas(conn, pairs), "lineage": lineage}

    return _guard(_read)


# 대신된 판(0289): 같은 AAS 다시 등록이 옛 모델을 deleted_at 으로 숨기고 옛 판의 details._registry.superseded_by 에 새 판 번호를 남긴다(db_supersede).
# 관리자 삭제(0254)는 행을 실제로 지우므로 지운 판은 행이 없다 — 「모델이 숨겨짐 + superseded_by 있음」 일 때만 대신된 판이다.
_SUPERSEDED_STEP = """
SELECT m.deleted_at IS NOT NULL AS hidden, v.details -> '_registry' ->> 'superseded_by' AS superseded_by
FROM model_version v JOIN ai_model m ON m.ai_model_id = v.ai_model_id
WHERE v.ai_model_version_id = %s
"""
SUPERSEDED_MAX_HOPS = 10


def get_superseded_by(db_url: str, version_id: int) -> int | None:
    """대신된 판 번호 → 지금 살아 있는 새 판 번호. 새 판이 또 대신됐으면 끝까지 따라간다(최대 SUPERSEDED_MAX_HOPS 걸음 · 고리는 멈춤).
    살아 있는 판 · 관리자가 지운 판 · 없는 번호 · 새 판이 지워진 줄 · 고리 · 걸음 초과는 None(안내할 것이 없다)."""

    def _read():
        with _connect(db_url) as conn:
            seen: set[int] = set()
            current = version_id
            for _ in range(SUPERSEDED_MAX_HOPS + 1):
                row = conn.execute(_SUPERSEDED_STEP, (current,)).fetchone()
                if row is None:
                    return None
                if not row["hidden"]:
                    return current if current != version_id else None
                nxt = row["superseded_by"]
                if nxt is None or not nxt.isdigit() or int(nxt) in seen or int(nxt) == current:
                    return None
                seen.add(current)
                current = int(nxt)
            return None

    return _guard(_read)


def _first_aas(conn, pairs: list[dict[str, Any]]) -> Any:
    """짝 목록(새 것부터) 중 AAS 가 있는 첫 짝의 aas_json. 없으면 None."""
    for p in pairs:
        if p["aas_identifier"] is not None:
            row = conn.execute(_AAS_OF_PAIR, (p["aas_composition_id"],)).fetchone()
            return row["aas_json"] if row else None
    return None


def list_datasets(db_url: str, limit: int, q: str | None = None) -> list[dict[str, Any]]:
    """데이터셋 줄(대표 판 포함). 「미정」 자리 데이터셋은 빼고 번호가 큰 것부터 limit 개. q 가 있으면 이름 · 태그에 그 글이 든 줄만."""
    find, words = (_FIND.format(t="d"), (q, q)) if q else ("", ())
    return _all(db_url, _DATASET + find + " ORDER BY d.ai_dataset_id DESC LIMIT %s", (UNDECIDED_DATASET, *words, limit))


def count_rows(db_url: str) -> dict[str, Any]:
    """모델 · 데이터셋 · 짝의 실제 줄 수."""
    return _all(db_url, _COUNTS, (UNDECIDED_DATASET, UNDECIDED_DATASET))[0]


def get_dataset(db_url: str, dataset_id: int) -> dict[str, Any] | None:
    """데이터셋 상세: 줄 + 판 목록 + 이어진 짝(모델) 목록 + 가장 새 AAS json. 없으면 None."""

    def _read():
        with _connect(db_url) as conn:
            row = conn.execute(_DATASET + " AND d.ai_dataset_id = %s", (UNDECIDED_DATASET, dataset_id)).fetchone()
            if row is None:
                return None
            versions = conn.execute(_DATASET_VERSIONS, (dataset_id,)).fetchall()
            pairs = conn.execute(_PAIRS_OF + " WHERE c.ai_dataset_id = %s ORDER BY c.aas_composition_id DESC", (dataset_id,)).fetchall()
            registrations = conn.execute(_REGISTRATIONS_OF_DATASET, (dataset_id,)).fetchall()
            vid = row["aid_version_id"]
            stored = conn.execute(_DATASET_OBJECT, (vid,)).fetchone() if vid is not None else None
            bound = conn.execute(_BOUND_VERSION, (str(vid),)).fetchone() if vid is not None else None
            card = ((row["bound_first_details"] or {}).get("_registry") or {}).get("dataset_card")  # bv 덩이가 늘 사전으로 짓는다
            return {"dataset": row, "versions": versions, "pairs": pairs, "aas_json": _first_aas(conn, pairs),
                    "dataset_card": card if isinstance(card, dict) else None,  # 받기 등록의 카드(0304)
                    "registration_details": [r["first_details"] for r in registrations], "dataset_file": row["file_summary"],
                    "stored_file": stored, "bound_version_id": bound["ai_model_version_id"] if bound else None}

    return _guard(_read)


def list_pairs(db_url: str, limit: int) -> list[dict[str, Any]]:
    """짝 줄(AAS 는 있으면) 번호가 큰 것부터 limit 개."""
    return _all(db_url, _PAIRS_OF + " ORDER BY c.aas_composition_id DESC LIMIT %s", (limit,))


def get_pair(db_url: str, composition_id: int) -> dict[str, Any] | None:
    """짝 상세: 짝 줄 + 모델 상세 + 데이터셋 상세 + 짝의 AAS json. 없으면 None."""

    def _read():
        with _connect(db_url) as conn:
            pair = conn.execute(_PAIR, (composition_id,)).fetchone()
            if pair is None:
                return None
            aas = conn.execute(_AAS_OF_PAIR, (composition_id,)).fetchone()
            return {"pair": pair, "aas_json": aas["aas_json"] if aas else None}

    out = _guard(_read)
    if out is None:
        return None
    pair = out["pair"]
    # 짝의 모델 · 데이터셋은 같은 읽기 길로 다시 읽는다(각각 읽기 전용 연결).
    first = _all(db_url, "SELECT min(ai_model_version_id) AS v FROM model_version WHERE ai_model_id = %s", (pair["ai_model_id"],))[0]["v"]
    model = get_model(db_url, first) if first is not None else None
    dataset = get_dataset(db_url, pair["ai_dataset_id"])
    return {**out, "model": model, "dataset": dataset}
