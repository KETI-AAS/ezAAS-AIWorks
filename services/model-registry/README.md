# model-registry

모델 묶음과 Hub 의 AASX 를 받아 행을 만들고 DE 띄우기 준비를 부른다. 지금은 부품까지다(AASX 읽기 · 명판 옮기기 · 한 트랜잭션 행 쓰기). HTTP 등록 경로 · DE 부르기 · Hub 받기는 아직 없다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/settings.py` | 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 시작을 멈춘다 |
| `app/errors.py` | `RegistrationError(status, code, message, retryable)` |
| `app/store.py` | 객체 저장소(S3 호환). input-files 와 같은 꼴 |
| `app/hub.py` | Hub 경계. `HubClient` 규약, 접속 정보가 없으면 `UnconfiguredHub` 가 실패 |
| `app/aasx.py` | AASX → AAS JSON(`read_environment`). zip 을 디스크에 풀지 않고, 원본 AAS 를 고치지 않는다. 셸의 administration 판 → `version_label` |
| `app/nameplate.py` | 명판(AINAMEPLATE) 일곱 컬렉션 → 일곱 칸(`extract`), URIOfTheProduct(`product_uri`) |
| `app/db.py` | 등록 행을 한 트랜잭션에 쓴다(`register_rows`). psycopg 는 이 파일에만 |
| `app/main.py` | `GET /health`, 오류 → `{"error":{...}}` 바꾸기 |
| `tests/` | 단위 시험 |
| `tests/integration/` | 시험 PG 에 붙는 통합 시험(`pg` 표시) |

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
| `registration.aasx_invalid` | 422 | AASX 를 읽을 수 없다(zip 아님 · 위험한 항목 이름 · 크기 · 명세 부분 없음 · AAS 3.0/3.1 아님) |
| `registration.aas_shell_count` | 422 | AAS 셸이 정확히 하나가 아니다 |
| `registration.nameplate_missing` | 422 | AINAMEPLATE 서브모델이 없다 |
| `registration.nameplate_ambiguous` | 422 | AINAMEPLATE 서브모델이 둘 이상이다 |
| `registration.product_uri_missing` | 422 | 명판에 URIOfTheProduct 값이 없다 |
| `registration.aas_already_registered` | 409 | 같은 AAS 의 같은 판(셸 id · version_label)이 이미 등록돼 있다. AAS 판을 올려 다시 등록한다 |
| `registration.unknown_actor` | 403 | 등록하는 사용자가 app_user 에 없다 |
| `registration.undecided_dataset_missing` | 500 | 「미정」 데이터셋 행이 없다. 마이그레이션을 올린다(재시도 불가) |
| `registration.db_unavailable` | 503 | DB 에 닿지 못했다(재시도 가능) |
| `registration.db_error` | 500 | DB 쓰기가 실패했다. 한 트랜잭션이라 행이 남지 않는다 |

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

### 통합 시험

`uv run pytest -m pg` 는 시험 PG(17)에 새 DB 를 만들어 엔진 `schema.sql` 과 `database/migrations/model-registry/` 의 「미정」 데이터셋 SQL 을 올리고, 끝나면 DB 를 지운다. 환경 변수 `AAS_TEST_DATABASE_URL`(서버 접속, `127.0.0.1` 로 쓴다)과 `REGISTRY_TEST_SCHEMA_SQL`(엔진 `schema.sql` 경로)이 필요하며, 없으면 변수 이름을 대고 실패한다.
