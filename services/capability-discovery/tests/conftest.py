"""시험 공통 준비.

`AIWORKS_S3_ENDPOINT` · `DEPLOY_ENGINE_URL` 는 기본값 없이 꼭 받는 설정이다(의미 없는 기본 주소를 뺐다).
설정을 읽는 시험이 그 둘을 하나하나 넣지 않아도 되도록 시험용 주소를 깔아 둔다.
이미 넣은 값과 일부러 지운 값(`monkeypatch.delenv`)은 각 시험이 정한 대로 간다.
"""
import pytest


@pytest.fixture(autouse=True)
def _required_endpoints(monkeypatch):
    import os

    for name, value in (("AIWORKS_S3_ENDPOINT", "http://s3.test"), ("DEPLOY_ENGINE_URL", "http://deploy-engine.test")):
        if not os.environ.get(name):
            monkeypatch.setenv(name, value)
