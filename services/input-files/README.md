# input-files

추론 입력 파일(이미지 · 음성)을 받아 S3 호환 객체 저장소에 올리고 `storage_object` 행을 만든 뒤 그 번호를 돌려준다. 모델 올리기와는 무관하다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/settings.py` | 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 시작을 멈춘다 |
| `app/store.py` | boto3(path 스타일 · s3v4). 버킷 확인 1회, `exists`, `upload` |
| `app/db.py` | `upsert_input_object`. 같은 내용은 첫 행을 재사용, 지워진 표시는 PUT 뒤에 푼다 |
| `app/main.py` | `GET /health`, `POST /inference-inputs` |
| `app/logsetup.py` | 로그 꼴(JSON 한 줄) · 요청 ID 그릇 · uvicorn 로거 걸기. model-registry 의 같은 파일과 같다 |
| `app/request_id.py` | 요청 ID 미들웨어(순수 ASGI, 가장 바깥). model-registry 의 같은 파일과 같다 |
| `app/audit.py` | `audit_log` 한 행 쓰기(`write_audit`) · detail 허용 목록 |
| `tests/` | 가짜 저장소 · 가짜 DB 로 도는 단위 시험 |

## 올리는 규칙

- 본문 = 파일 그대로. 머리글 `Content-Type`, `X-File-Name`(URI 인코딩), `X-Actor-User-Id`(정수, Next 경로가 서버값으로 붙임).
- 본문은 임시 파일로 흘리며 SHA-256 을 센다. 메모리에 모으지 않는다.
- 키는 `sha256/<hex 64>`. 객체가 없을 때만 PUT, 그 뒤에 행을 쓴다.
- 성공 `201 {"storage_object_id","content_hash","size_bytes","reused"}`.
- 오류 `{"error":{"code","message","retryable"}}`: `input.empty` 400, `input.bad_actor` 400, `input.too_large` 413, `input.store_unavailable` 503, `input.db_unavailable` 503(503 은 `Retry-After: 5`).

## 로그 꼴 · 요청 ID · 감사

**로그**: 줄마다 JSON 한 줄 `ts · level · service(input-files) · logger · trace_id · job(늘 -) · event · msg`(예외가 있으면 끝에 `exc`). 꼴은 엔진 `docs/로그-꼴.md` 와 같고 model-registry 와 같다. 루트 로거와 `uvicorn` 계열 로거가 모두 이 꼴이다. 접근 줄은 질의 문자열을 지우고 `/health` 2xx 는 뺀다. `REGISTRY_LOG_FORMAT=text` 면 평문. `app/logsetup.py` · `app/request_id.py` 는 model-registry 의 같은 이름 파일과 글자까지 같다 — 같이 고친다.

**요청 ID**: `X-Request-ID`(옛 `X-Trace-Id` 도)가 UUID 이면 소문자로 받고 아니면 새로 만든다. 응답 머리글로 돌려주고(500 포함) 그 요청의 로그 줄 `trace_id` 와 감사 `request_id` 가 된다. 이 서비스는 엔진을 부르지 않는다.

**감사**: `POST /inference-inputs` 는 `storage_object` 행을 쓰는 같은 트랜잭션에서 `audit_log` 한 행을 남긴다 — `actor_kind=user` · 행위자 = `X-Actor-User-Id` · `action=input.upload` · 대상 `storage_object` 번호 · `detail` = `{"reused","size_bytes"}`(파일 이름 · 해시 · 올린 내용은 넣지 않는다). 같은 내용을 다시 올려 행이 그대로여도 올린 행위로 한 행 남긴다(`reused=true`).

## 실행

값은 셸 환경에서만 준다. 파일에 적지 않는다.

| 변수 | 뜻 | 기본 |
|---|---|---|
| `REGISTRY_S3_ENDPOINT` | 저장소 주소 | `http://127.0.0.1:7070` |
| `REGISTRY_S3_ACCESS_KEY` | 접근 키(필수) | 없음 |
| `REGISTRY_S3_SECRET_KEY` | 비밀 키(필수) | 없음 |
| `REGISTRY_S3_REGION` | 리전 | `us-east-1` |
| `REGISTRY_INPUT_BUCKET` | 입력 버킷(없으면 첫 사용 때 만든다) | `aas-inputs` |
| `REGISTRY_DB_URL` | psycopg 접속 문자열(필수) | 없음 |
| `REGISTRY_INPUT_MAX_BYTES` | 파일 상한 | 500,000,000 바이트(DE `job_max_file_bytes` 와 같다) |
| `REGISTRY_LOG_FORMAT` | 로그 꼴. `json`(한 줄) 또는 `text`(되돌림용 평문) | `json` |
| `REGISTRY_LOG_LEVEL` | 로그 수준 | `INFO` |

```
cd services/input-files
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8101
```

Next 쪽은 `REGISTRY_INPUTS_URL`(기본 `http://127.0.0.1:8101`)로 이 서비스를 찾는다.

## 시험

```
uv run pytest -q
```
