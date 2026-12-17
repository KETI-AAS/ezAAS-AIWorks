-- 누가:   registry (sohyun) · 2026-12-17
-- 무엇을: aas_composition 에 application_environment · usage_purpose, model_version 에 application · main_function · expected_effect,
--         ai_dataset 에 data_category 칸(모두 text · NULL 허용)을 더한다
-- 왜:     ① 등록 뒤 LLM 이 만드는 학습 조합 · 모델 설명(asset_description_store.py)을 넣을 칸이 없어 설명 생성이 통째로 건너뛰어졌다
--            (저장 키: aas_composition_id · ai_model_version_id. 모델 설명 요약은 기존 model_version.details 의 llm_summary 에 둔다.
--            ai_model.description 과 원본 aas_json 은 그대로 둔다)
--         ② AI 자산 등록 → 데이터셋 정보의 「데이터 카테고리」를 넣을 칸이 없었다. 옛 행은 NULL 이다
-- 반영 순서: 이 DDL 을 먼저 넣고 RegistryEngine 을 올린다(칸이 없으면 설명 생성은 건너뛰고 등록만 된다)
-- 정본 반영: 지식 허브 gen_final_erd.py → schema.sql → DeployEngine migrations/manual/ 에 이 파일을 같은 이름으로 옮긴다
-- 되돌림: RegistryEngine 을 앞 판으로 내린 뒤 아래 줄을 한 트랜잭션으로 돌린다.
--   BEGIN; SET LOCAL search_path = aiworks; SET LOCAL lock_timeout = '2s';
--   ALTER TABLE aas_composition DROP COLUMN application_environment, DROP COLUMN usage_purpose;
--   ALTER TABLE model_version DROP COLUMN application, DROP COLUMN main_function, DROP COLUMN expected_effect;
--   ALTER TABLE ai_dataset DROP COLUMN data_category; COMMIT;
BEGIN;
SET LOCAL search_path = aiworks;
SET LOCAL lock_timeout = '2s';

ALTER TABLE aas_composition ADD COLUMN application_environment text;
ALTER TABLE aas_composition ADD COLUMN usage_purpose text;
COMMENT ON COLUMN aas_composition.application_environment IS '적용 환경 — LLM 생성 학습 조합 설명';
COMMENT ON COLUMN aas_composition.usage_purpose IS '사용 목적 — LLM 생성 학습 조합 설명';

ALTER TABLE model_version ADD COLUMN application text;
ALTER TABLE model_version ADD COLUMN main_function text;
ALTER TABLE model_version ADD COLUMN expected_effect text;
COMMENT ON COLUMN model_version.application IS '적용 분야 — LLM 생성 모델 설명';
COMMENT ON COLUMN model_version.main_function IS '주요 기능 — LLM 생성 모델 설명';
COMMENT ON COLUMN model_version.expected_effect IS '기대 효과 — LLM 생성 모델 설명';

ALTER TABLE ai_dataset ADD COLUMN data_category text;
COMMENT ON COLUMN ai_dataset.data_category IS '데이터 카테고리 — AI 자산 등록 화면에서 고른 값';

COMMIT;
