-- 누가:   panghoon · 2026-11-07
-- 무엇을: ai_dataset 에 자리표시 행 하나(product_aas_identifier = urn:aiworks:dataset:undecided)를 더한다. 여러 번 돌려도 한 행이다.
-- 왜:     aas_composition 은 ai_dataset_id 를 NOT NULL 로 요구한다. 모델 등록 서비스는 데이터셋을 정하기 전에 짝을 만들므로 모든 짝이 이 행을 건다.
-- 없앨 때: 데이터셋을 정하는 단계가 생기면 짝의 ai_dataset_id 를 실제 데이터셋으로 옮기고 이 행을 지운다(모델 등록 서비스).
BEGIN;
SET LOCAL search_path = aiworks;
INSERT INTO ai_dataset (name, task_type, description, product_aas_identifier)
SELECT '(미정)', '미정',
       '데이터셋을 정하기 전까지 모든 짝이 거는 자리표시. 데이터셋을 정하면 없앤다(모델 등록 서비스).',
       'urn:aiworks:dataset:undecided'
WHERE NOT EXISTS (
    SELECT 1 FROM ai_dataset WHERE product_aas_identifier = 'urn:aiworks:dataset:undecided'
);
COMMIT;
