# AI Works 아키텍처

AI Works 의 서비스 구성, 서비스 사이의 연결 방법, 공통 DB·저장소를 정리한 문서입니다.
처음 보는 용어는 [용어집](../GLOSSARY.md)을 먼저 확인하세요.

## 1. 전체 구성

화면(frontend)은 하나이고, 그 아래에 백엔드 서비스 3개가 있습니다.
서비스들은 **공통 PostgreSQL** 과 **RustFS(S3 호환 객체 저장소)** 를 함께 씁니다.

```
                          ┌──────────────────────┐
                          │   frontend (Next.js)  │
                          └──────────┬───────────┘
          ┌──────────────────────────┼──────────────────────────┐
          ▼                          ▼                          ▼
┌─────────────────────┐  ┌────────────────────────┐  ┌──────────────────────┐
│ capability-discovery│  │ dataset-orchestration  │  │ ai-deploy            │
│                     │  │                        │  │ = DeployEngine       │
│ 모델·데이터셋 짝(Pair) │  │ 원천 데이터 → AI-Ready   │  │   (별도 저장소)        │
│ 관리의 기준점          │  │ 데이터셋 생성             │  │ 추론 · 학습           │
└──────────┬──────────┘  └───────────┬────────────┘  └──────────┬───────────┘
           │                         │                          │
           ▼                         ▼                          ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ 공통 PostgreSQL (스키마 aiworks)                                             │
└───────────────────────────────────────────────────────────────────────────┘
┌───────────────────────────────────────────────────────────────────────────┐
│ RustFS (S3 호환 객체 저장소) — 원천 · 표준화 데이터 · AI-Ready 데이터 · 모델 묶음   │
└───────────────────────────────────────────────────────────────────────────┘
```

## 2. 서비스별 역할

| 서비스 | 위치 | 하는 일 |
|---|---|---|
| **frontend** | `frontend/` | 사용자 화면. 세 서비스의 API 를 부른다 |
| **capability-discovery** | `services/capability-discovery/` | ModelHub 에서 미러링한 AAS 를 기반으로 사용자별 원본 데이터를 갱신한다. **AI 모델–데이터셋 짝(Pair)을 관리하는 기준점**이다. AASX → JSON 변환도 여기서 한다 |
| **dataset-orchestration** | `services/dataset-orchestration/` | 원천 데이터 업로드 → RustFS 적재 → 시맨틱 매핑 → 공통 전처리 → 특화 전처리 → AI-Ready 데이터셋 생성. 만든 데이터셋의 저장 위치를 공통 DB 에 등록한다 |
| **ai-deploy (DeployEngine)** | 별도 저장소 `KETI-AAS/DeployEngine` | AI-Ready 데이터셋과 등록된 모델로 **추론 · 학습**을 실행한다. 잡 큐, 워커, 모델 컨테이너(BentoML), 학습 컨테이너를 가진다 |

### DeployEngine 을 별도 저장소로 두는 이유

- 규모가 크고(파이썬 약 4만 줄, 모델·학습 컨테이너 이미지 포함) 화면 쪽과 배포 주기가 다르다
- 도커 소켓을 쥐는 에이전트, 외부 통신이 막힌 워커 등 **보안 경계가 다르다**
- 자체 개발 규약(uv · ruff · 아키텍처 테스트 · 병합 검사)을 가지고 있다

AI Works 와 DeployEngine 은 코드를 공유하지 않고, 아래 3장의 **연결 지점**으로만 만난다.

## 3. 서비스 사이의 연결 지점

데이터셋 파일은 서비스끼리 HTTP 로 주고받지 않습니다. **공통 DB 의 행 번호와 RustFS 경로**가 서로를 잇는 약속입니다.

```
① 사용자가 capability-discovery 에서 모델–데이터셋 짝을 고른다
② dataset-orchestration 이 AI-Ready 데이터셋을 만든다
     → RustFS ai-ready 버킷에 파일 저장
     → 공통 DB 에 storage_object · ai_ready_dataset 행 기록
③ frontend 가 ai_ready_dataset_id 로 DeployEngine API 에 학습·추론을 요청한다
④ DeployEngine 이 DB 행을 따라 RustFS 에서 데이터를 읽어 실행한다
     (train_run · inference_job 이 ai_ready_dataset_id 를 외래 키로 가리킨다)
```

| 연결 지점 | 약속 |
|---|---|
| DeployEngine API | DeployEngine 저장소의 `docs/DE-API-계약.md`. 오류 형식 `{"error": {"code", "message", "retryable"}}`, 요청 번호 머리글 `X-Request-ID` |
| 공통 DB | 아래 4장. 테이블마다 쓰는 서비스가 정해져 있다 |
| RustFS | 파일은 API 본문으로 보내지 않는다. 저장소에 올리고 `storage_object` 행 번호를 넘긴다 |

## 4. 공통 DB (PostgreSQL)

- 스키마 이름: `aiworks`
- 스키마 원본: DeployEngine 저장소 `migrations/schema.sql` (ERD 에서 자동 생성. 손으로 고치지 않는다)
- ERD: 이 저장소 `DB스키마 작업/AIworks.erd.json`
- **DB 구조는 혼자 바꾸지 않는다.** 바꿀 때는 PR 에 「DB 구조 변경 있음」과 바뀐 테이블을 적는다

### 테이블을 쓰는 쪽

DeployEngine 은 화면 쪽(AI Works)이 쓰는 테이블을 **읽기만** 합니다.

| 영역 | 테이블 | 쓰는 쪽 |
|---|---|---|
| 모델 · AAS · 짝 | `ai_model` · `model_version` · `aas_instance` · `aas_composition` · `ai_dataset` · `dataset_version` | AI Works (capability-discovery) |
| ModelHub 미러 | `hub_aas_instance` · `hub_aas_instance_submodel` · `hub_*` | DeployEngine 의 미러 동기화 |
| 데이터셋 생성 | `legacy_dataset` · `dataset_build` · `ai_ready_dataset` | AI Works (dataset-orchestration) |
| 파일 | `storage_object` | 올린 파일은 AI Works, 결과 파일·체크포인트는 DeployEngine |
| 추론 · 학습 | `prep_job` · `inference_job` · `train_run` · `train_result` · `serving_spec` 등 | DeployEngine |
| 공통 | `app_user` · `audit_log` · `system_setting` | 공통 |

### 로컬에서 공통 DB 띄우기

```bash
# 1) PostgreSQL 17 (비밀번호는 셸에서 정하고 파일에 쓰지 않는다)
#    호스트 포트는 55432 — 5432 는 다른 PostgreSQL 이 쓰는 경우가 많아 피한다
read -rs AIWORKS_PG_PASSWORD && export AIWORKS_PG_PASSWORD
docker run -d --name aiworks-db \
  -e POSTGRES_USER=aas -e POSTGRES_PASSWORD="$AIWORKS_PG_PASSWORD" -e POSTGRES_DB=aas \
  -e POSTGRES_INITDB_ARGS="--locale-provider=builtin --builtin-locale=C.UTF-8" \
  -e TZ=UTC -e PGTZ=UTC \
  -p 127.0.0.1:55432:5432 -v aiworks_pgdata:/var/lib/postgresql/data postgres:17

# 2) 스키마 적용 (DeployEngine 저장소의 migrations/schema.sql)
docker exec -i aiworks-db psql -U aas -d aas -v ON_ERROR_STOP=1 < schema.sql

# 3) 확인 — 테이블 40개
docker exec aiworks-db psql -U aas -d aas -c "\dt aiworks.*"
```

## 5. 공통 개발 규약 (DeployEngine 기준으로 맞춰 가는 중)

| 항목 | 기준 |
|---|---|
| 패키지 관리 | uv (`uv.lock` 커밋) |
| 포맷 · 린트 | ruff, 줄 길이 100 |
| 오류 응답 | `{"error": {"code": "...", "message": "...", "retryable": false}}`. `code` 는 기계용, 화면 문구는 프론트가 `code` 로 만든다 |
| 요청 번호 | 모든 요청 · 응답에 `X-Request-ID` |
| 로그 | JSON 한 줄, 요청 번호(`trace_id`) 포함. 개인정보·데이터 행은 찍지 않는다 |

지금 AI Works 서비스들은 poetry · `{"detail": ...}` 형식을 쓰고 있어, 단계적으로 위 기준으로 옮깁니다.

## 6. 남은 결정

| 항목 | 내용 |
|---|---|
| connect-de 브랜치 통합 | `model-registry`(모델 등록) → capability-discovery 로 합치기로 함. `input-files`(추론 입력 업로드)의 위치는 결정 필요 |
| ERD 와 스키마 차이 | ERD 에만 있는 `app_user.is_platform_admin`, `audit_log.aas_instance_id` 를 스키마에 반영할지 |
| dataset-orchestration 저장 | 지금은 서비스 로컬 JSON 파일에 저장 → 공통 DB 테이블(`legacy_dataset` · `dataset_build` · `ai_ready_dataset`)로 전환 |
| 전처리 | 공통 전처리 · 특화 전처리 구현 (`app/preprocessing/` 는 아직 비어 있음) |
