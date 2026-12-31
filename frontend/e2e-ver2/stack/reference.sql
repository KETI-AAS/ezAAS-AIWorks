-- 시험 틀의 참조 줄. 사용자는 지어낸 사람 하나(example.com)다. 회사 · 사람 자료를 옮기지 않는다.
-- db_role 한 줄은 schema.sql 이 이미 넣는다.
SET search_path = aiworks;
INSERT INTO app_user (app_user_id, email, organization, role, created_at) OVERRIDING SYSTEM VALUE
VALUES (1, 'e2e-tester@example.com', '시험 기관', 'User', now());
SELECT setval(pg_get_serial_sequence('aiworks.app_user', 'app_user_id'), 1);

INSERT INTO hub_submodel_type_map (hub_submodel_type_map_id, semantic_id, capa_submodel_type, note) OVERRIDING SYSTEM VALUE VALUES
 (1, 'https://admin-shell.io/idta/SubmodelTemplate/AIDataset/1/0', 'AID', 'IDTA 표준 체계'),
 (2, 'https://ezmodel-hub.re.kr/SubmodelTemplate/AIDatasetForManufacturing/1/0', 'AID', 'Hub 자체 템플릿 체계'),
 (3, 'https://ezmodel-hub.re.kr/Submodel/AIDatasetForManufacturing/1/0', 'AID', 'Hub Submodel/ 경로(구버전/변종)'),
 (4, 'https://admin-shell.io/idta/SubmodelTemplate/AIModelNameplate/1/0', 'AIMN', 'IDTA 표준 체계'),
 (5, 'https://ezmodel-hub.re.kr/SubmodelTemplate/AIModelNameplateForManufacturing/1/0', 'AIMN', 'Hub 자체 템플릿 체계'),
 (6, 'https://ezmodel-hub.re.kr/Submodel/AIModelNameplateForManufacturing/1/0', 'AIMN', 'Hub Submodel/ 경로(구버전/변종)'),
 (7, 'https://admin-shell.io/idta/SubmodelTemplate/AIDeployment/1/0', 'AIDEPLOY', 'IDTA 표준 체계');
SELECT setval(pg_get_serial_sequence('aiworks.hub_submodel_type_map', 'hub_submodel_type_map_id'), 7);

INSERT INTO env_profile (env_profile_id, framework, framework_version, python_version, accelerator, image_ref, build_state) OVERRIDING SYSTEM VALUE VALUES
 (2, 'catboost', '1.2.10', '3.12', 'cpu', 'aas/bento-catboost:py3.12', 'ready'),
 (3, 'xgboost', '3.4.1', '3.12', 'cpu', 'aas/bento-xgboost:py3.12', 'ready'),
 (4, 'lightgbm', '4.7.0', '3.12', 'cpu', 'aas/bento-lightgbm:py3.12', 'ready'),
 (5, 'sklearn', '1.9.1', '3.12', 'cpu', 'aas/bento-sklearn:py3.12', 'ready'),
 (6, 'catboost', '1.2.10', '3.9', 'cpu', 'aas/bento-catboost:py3.9', 'ready'),
 (7, 'xgboost', '2.1.4', '3.9', 'cpu', 'aas/bento-xgboost:py3.9', 'ready'),
 (8, 'lightgbm', '4.6.0', '3.9', 'cpu', 'aas/bento-lightgbm:py3.9', 'ready'),
 (9, 'sklearn', '1.6.1', '3.9', 'cpu', 'aas/bento-sklearn:py3.9', 'ready');
SELECT setval(pg_get_serial_sequence('aiworks.env_profile', 'env_profile_id'), 9);
