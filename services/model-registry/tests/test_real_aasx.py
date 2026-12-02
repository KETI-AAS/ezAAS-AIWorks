# 실제 묶음 AASX 한 개로 명판 · 데이터셋을 찾는지만 본다(real_aasx 표시, 기본 실행에서 빠진다).
# 필요한 환경 변수: REGISTRY_TEST_AASX(파일 경로). 실제 템플릿의 semanticId 는 REGISTRY_NAMEPLATE_SEMANTIC_IDS ·
# REGISTRY_DATASET_SEMANTIC_IDS 로 셸에서만 준다. 값은 찍지 않고 찾았는지와 알림 낱말만 단언한다.
import os

import pytest

from app import aasx, annotation, dataset, nameplate
from app.settings import _list

pytestmark = pytest.mark.real_aasx


def test_real_aasx_finds_nameplate_and_dataset():
    path = os.environ.get("REGISTRY_TEST_AASX", "")
    if not path:
        pytest.fail("환경 변수 REGISTRY_TEST_AASX 이 없다 - real_aasx 표시 시험에 필요하다", pytrace=False)
    env = aasx.read_environment(path)["environment"]
    np_ids, ds_ids = _list("REGISTRY_NAMEPLATE_SEMANTIC_IDS"), _list("REGISTRY_DATASET_SEMANTIC_IDS")
    extracted = nameplate.extract(env, semantic_ids=np_ids)
    assert extracted["submodel_id"]
    assert not [s for s in extracted["skipped"] if s["modelType"] == "Range"]  # 명판 Range 는 옮겨지고 건너뜀에 안 남는다
    assert nameplate.product_uri(env, semantic_ids=np_ids)
    rows, notes = dataset.extract(env, semantic_ids=ds_ids)
    assert rows is not None, notes
    issues = list(notes)
    if rows.annotation_file:
        data, issue = aasx.read_supplementary(path, rows.annotation_file)
        if data is not None:
            _, issue = annotation.read_target(data, rows.annotation_file)
        if issue:
            issues.append(issue)
    print("task_type:", rows.task_type, "| notes:", issues)  # 낱말만
