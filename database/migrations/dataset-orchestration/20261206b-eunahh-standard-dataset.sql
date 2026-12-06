-- 누가:   aidata (eunahh) · 2026-12-06
-- 무엇을: dataset_build 에 standard_storage_object_id, ai_ready_dataset 에 aas_storage_object_id 칸(NULL 허용 · storage_object FK)을 더한다
-- 왜:     데이터셋 생성을 레거시 → 표준(시맨틱 매핑 + 공통 전처리) → AI-Ready(특화 전처리) 3단계로 나눠, 단계마다 RustFS 파일을 행 번호로 가리킨다. 표준 데이터 파일과 데이터셋 AAS(aas.json, 카탈로그) 파일을 가리킬 칸이 없었다. 옛 행은 NULL 이다
-- 반영 순서: 이 DDL 을 먼저 넣고 dataset-orchestration 을 올린다(칸이 없으면 표준 데이터 · AI-Ready 기록이 실패한다)
-- 정본 반영: 지식 허브 gen_final_erd.py → schema.sql → DeployEngine migrations/manual/ 에 이 파일을 같은 이름으로 옮긴다
-- 되돌림: dataset-orchestration 을 앞 판으로 내린 뒤 아래 줄을 한 트랜잭션으로 돌린다.
--   BEGIN; SET LOCAL search_path = aiworks; SET LOCAL lock_timeout = '2s';
--   ALTER TABLE dataset_build DROP COLUMN standard_storage_object_id;
--   ALTER TABLE ai_ready_dataset DROP COLUMN aas_storage_object_id; COMMIT;
BEGIN;
SET LOCAL search_path = aiworks;
SET LOCAL lock_timeout = '2s';

ALTER TABLE dataset_build ADD COLUMN standard_storage_object_id bigint;
ALTER TABLE dataset_build ADD CONSTRAINT fk_dataset_build_standard_storage_object_id
    FOREIGN KEY (standard_storage_object_id) REFERENCES storage_object (storage_object_id);
COMMENT ON COLUMN dataset_build.standard_storage_object_id IS '표준 데이터(시맨틱 매핑 + 공통 전처리 결과) 파일 FK';

ALTER TABLE ai_ready_dataset ADD COLUMN aas_storage_object_id bigint;
ALTER TABLE ai_ready_dataset ADD CONSTRAINT fk_ai_ready_dataset_aas_storage_object_id
    FOREIGN KEY (aas_storage_object_id) REFERENCES storage_object (storage_object_id);
COMMENT ON COLUMN ai_ready_dataset.aas_storage_object_id IS '데이터셋 AAS(aas.json) 파일 FK — 카탈로그';

COMMIT;
