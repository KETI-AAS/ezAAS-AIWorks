# model-registry

모델 묶음과 Hub 의 AASX 를 받아 행을 만들고 DE 띄우기 준비를 부른다. 지금은 뼈대다(`/health` 와 오류 바꾸기만 있고 등록 경로는 없다).

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/settings.py` | 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 시작을 멈춘다 |
| `app/errors.py` | `RegistrationError(status, code, message, retryable)` |
| `app/store.py` | 객체 저장소(S3 호환). input-files 와 같은 꼴 |
| `app/hub.py` | Hub 경계. `HubClient` 규약, 접속 정보가 없으면 `UnconfiguredHub` 가 실패 |
| `app/main.py` | `GET /health`, 오류 → `{"error":{...}}` 바꾸기 |
| `tests/` | 단위 시험 |

## 환경 변수

값은 셸 환경에서만 준다. 파일에 적지 않는다.

| 변수 | 뜻 | 기본 |
|---|---|---|
| `REGISTRY_S3_ENDPOINT` | 저장소 주소 | `http://127.0.0.1:7070` |
| `REGISTRY_S3_ACCESS_KEY` | 접근 키(필수) | 없음 |
| `REGISTRY_S3_SECRET_KEY` | 비밀 키(필수) | 없음 |
| `REGISTRY_S3_REGION` | 리전 | `us-east-1` |
| `REGISTRY_MODEL_BUCKET` | 모델 버킷 | `aas-models` |
| `REGISTRY_DB_URL` | psycopg 접속 문자열(필수) | 없음 |
| `REGISTRY_DE_URL` | DE 주소 | `http://127.0.0.1:8000` |
| `REGISTRY_HUB_URL` | Hub 주소. 비면 Hub 미설정 — 등록은 hub_not_configured 로 실패 | 빈 값 |
| `REGISTRY_MODEL_MAX_BYTES` | 모델 묶음 상한 | 500,000,000 바이트 |

## 오류 코드

오류는 `{"error":{"code","message","retryable"}}`. 재시도할 수 있는 오류에는 `Retry-After: 5`.

| 코드 | 상태 | 뜻 |
|---|---|---|
| `registration.hub_not_configured` | 503 | Hub 접속 정보가 아직 없다(재시도 불가) |

## 실행

```
cd services/model-registry
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8102
```

## 시험

```
uv run pytest -q
```

기본 실행은 단위만 돈다. `pg` · `de` · `real_aasx` 표시 시험은 `-m` 으로 고른다. 고른 시험에 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
