# ezAAS-AIWorks

AAS 기반 제조 AI 활용 플랫폼입니다. 제조 AI 모델과 데이터셋을 등록하고 찾습니다. 레거시 제조 데이터를 의미 매핑하고 전처리해 AI-Ready 데이터셋으로 만듭니다. 모델이 데이터에 맞는지 검증하고, 학습과 추론까지 이어서 실행합니다.

- 용어는 [docs/GLOSSARY.md](docs/GLOSSARY.md)를 따릅니다(서비스 이름 · 화면 용어 · 버킷).
- 서비스 사이의 연결과 공통 DB는 [docs/architecture/README.md](docs/architecture/README.md)에 정리돼 있습니다.
- 브랜치와 커밋 규칙은 [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md)와 [CONTRIBUTING.md](CONTRIBUTING.md)를 봅니다.

---

## 1. 전체 구조

```
브라우저
  └─ front (Next.js) :8280 ─ 화면 + /api 중계
       ├─ /api/…(아래 둘 말고 전부) ─→ RegistryEngine :8281   모델 · 데이터셋 등록, AAS 카탈로그
       ├─ /api/dataset-engine/…    ─→ DatasetEngine  :8282   수집 · 의미 매핑 · AI-Ready 데이터셋
       │                                 └─→ 전처리 에이전트 :8284   전처리 코드 생성 · 검증 (Ollama · Docker)
       └─ /api/deploy-engine/…     ─→ DeployEngine   :8283   올리기 검사 · 학습 · 추론 (별도 저장소)

세 엔진이 함께 쓰는 곳
  - AI Works 테이블: PostgreSQL(aiworks 스키마) :55432
  - RustFS: S3 호환 객체 저장소 :9000
```

| 서비스 | 폴더 | 포트 | 하는 일 |
|---|---|---|---|
| front | `frontend/` | 8280 | 화면 전체. 브라우저는 front 의 `/api` 만 부르고, front 서버가 각 엔진으로 중계합니다 |
| RegistryEngine | `services/registry-engine/` | 8281 | 허브 AAS 와 모델 파일로 모델 · 데이터셋을 등록하고, DeployEngine 띄우기 준비를 부릅니다. AAS 카탈로그 |
| DatasetEngine | `services/dataset-engine/` | 8282 | 원천 데이터 수집 → 의미 매핑 → 공통 · 특화 전처리 → AI-Ready 데이터셋 |
| 전처리 에이전트 | `services/dataset-engine/preprocessing-agent/` | 8284 | DatasetEngine 이 부르는 전처리 코드 생성 · 검증(Ollama + 로컬 Docker) |
| DeployEngine | 별도 저장소 [KETI-AAS/DeployEngine](https://github.com/KETI-AAS/DeployEngine) | 8283 | 모델 올리기 검사 · 학습 · 추론 실행 |

front 의 중계 규칙:

| front 주소 | 가는 곳 | 설정 이름 |
|---|---|---|
| `/api/deploy-engine/…` | DeployEngine (허용한 주소만) | `DEPLOY_ENGINE_URL` |
| `/api/dataset-engine/…` | DatasetEngine `/api/v1/…` | `DATASET_ENGINE_URL` |
| 그 밖의 `/api/…` | RegistryEngine | `REGISTRY_ENGINE_URL` |

### 폴더

```
frontend/                 Next.js 화면 · /api 중계 (app · components · lib)
services/
  registry-engine/        RegistryEngine (FastAPI)
  dataset-engine/         DatasetEngine (FastAPI)
    preprocessing-agent/  전처리 에이전트 (FastAPI, 따로 띄움)
database/migrations/      서비스별 DDL (정본 스키마는 DeployEngine 저장소 migrations/schema.sql)
DB스키마 작업/              ERD 원본
contracts/                서비스 사이 약속 예시
scripts/
  local-stack.sh          로컬 전체 띄우기 · 멈추기 · 로그
  e2e/                    전체 흐름 시험 스크립트
docs/                     용어 · 아키텍처 · git 규칙
test/data/                시험용 데이터
```

> 루트의 `docker-compose.yml` 은 초기 틀이라 지금 포트 · 구성과 맞지 않습니다. 로컬 실행은 아래 `scripts/local-stack.sh` 를 씁니다.

---

## 2. 준비물

| 도구 | 버전 | 쓰는 곳 |
|---|---|---|
| Docker | Docker Desktop 등 | 공통 DB · RustFS · 전처리 코드 실행 · DeployEngine 모델 컨테이너 |
| Node.js | 22 이상 | front |
| pnpm | 10 이상 (`corepack enable`) | front |
| Python | 3.12 | RegistryEngine · DatasetEngine · 전처리 에이전트 |
| uv | 최신 | RegistryEngine · 전처리 에이전트 가상환경, DeployEngine |
| poetry | 2.x | DatasetEngine |
| Ollama | 최신 | 전처리 에이전트(전처리를 쓸 때만) |

---

## 3. 처음 한 번 설정

모든 명령은 저장소 맨 위 폴더에서 시작합니다.

### 3-1. 저장소 받기

```bash
git clone https://github.com/KETI-AAS/ezAAS-AIWorks.git
git clone https://github.com/KETI-AAS/DeployEngine.git   # DeployEngine 까지 띄울 때
cd ezAAS-AIWorks
```

### 3-2. 공통 DB 와 RustFS 띄우기

공통 DB(`aiworks-db`)와 RustFS 는 실행 스크립트가 띄우지 않습니다. 먼저 한 번 띄워 둡니다.

```bash
# 공통 DB — PostgreSQL 17, 호스트 포트 55432 (5432 는 다른 PostgreSQL 과 겹치는 일이 많아 피함)
read -rs AIWORKS_PG_PASSWORD && export AIWORKS_PG_PASSWORD
docker run -d --name aiworks-db \
  -e POSTGRES_USER=aas -e POSTGRES_PASSWORD="$AIWORKS_PG_PASSWORD" -e POSTGRES_DB=aas \
  -e POSTGRES_INITDB_ARGS="--locale-provider=builtin --builtin-locale=C.UTF-8" \
  -e TZ=UTC -e PGTZ=UTC \
  -p 127.0.0.1:55432:5432 -v aiworks_pgdata:/var/lib/postgresql/data postgres:17

# 스키마 넣기 — DeployEngine 저장소의 정본 스키마
docker exec -i aiworks-db psql -U aas -d aas -v ON_ERROR_STOP=1 < ../DeployEngine/migrations/schema.sql
# 아직 정본에 들어가지 않은 DDL 이 database/migrations/ 에 있으면 이어서 넣는다(파일 머리말의 반영 순서를 따른다)

# RustFS — 9000(API) · 9001(콘솔). 단계별 버킷(landing · legacy · standard · ai-ready)도 만든다
docker compose -f services/dataset-engine/docker-compose.poc.yml up -d rustfs s3-init
```

RustFS 접속 키는 `services/dataset-engine/docker-compose.poc.yml` 에 있는 로컬 시험용 값입니다. 모델 버킷(`aas-models`)은 RegistryEngine 이 처음 쓸 때 만듭니다.

### 3-3. `.env` 만들기

설정은 저장소 맨 위 `.env` 한 파일에 모읍니다. front · RegistryEngine · DatasetEngine · 실행 스크립트가 모두 이 파일을 읽습니다. `.env` 는 git 에 올리지 않습니다.

```bash
cp .env.example .env
```

꼭 채울 값:

| 이름 | 값 |
|---|---|
| `AIWORKS_DATABASE_URL` | `postgresql://aas:<비밀번호>@127.0.0.1:55432/aas` |
| `AIWORKS_S3_ACCESS_KEY` · `AIWORKS_S3_SECRET_KEY` | 3-2 의 RustFS 키 |
| `DEPLOY_ENGINE_DIR` | DeployEngine 저장소를 받은 절대 경로 |
| `PREPROCESSING_AGENT_RUNS_DIR` | 전처리 실행 폴더를 만들 절대 경로 |

나머지는 예시 값 그대로 두면 로컬에서 돌아갑니다. 서비스 한 곳에서만 쓰는 값은 `services/*/.env.example`, `frontend/.env.example` 에 따로 있습니다. DeployEngine 은 자기 저장소의 `.env` 를 읽으므로, 그 저장소의 `.env.example` 을 따라 따로 채웁니다.

### 3-4. 의존성 설치

```bash
# front
(cd frontend && pnpm install)

# RegistryEngine — 실행 스크립트가 services/registry-engine/.venv 를 씀
(cd services/registry-engine && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r pyproject.toml pytest)

# DatasetEngine — poetry 가상환경
(cd services/dataset-engine && poetry env use python3.12 && poetry install)

# 전처리 에이전트 — 실행 스크립트가 .venv 를 씀
(cd services/dataset-engine/preprocessing-agent && uv venv --python 3.12 .venv \
  && uv pip install --python .venv/bin/python -r requirements.txt fastapi uvicorn python-multipart)

# DeployEngine — 그 저장소 규칙대로
(cd ../DeployEngine && uv sync)
```

전처리 에이전트를 쓸 때는 Ollama 모델도 만듭니다(`.env.example` 의 `PREPROCESSING_AGENT_LLM_MODEL` 설명 참고).

```bash
printf 'FROM gemma3:12b\nPARAMETER num_ctx 24576\n' > /tmp/Modelfile && ollama create gemma3-12b-aiworks -f /tmp/Modelfile
docker pull python:3.12-slim
```

### 3-5. 개발용 데이터 넣기 (선택)

```bash
set -a; . ./.env; set +a
# 사용자 2명 + PCB 식각률 모델 · 데이터셋 한 쌍
(cd services/dataset-engine && poetry run python scripts/seed_aiworks.py)
# 모델 등록 화면의 허브 목록에 고를 AAS 하나 넣기
services/registry-engine/.venv/bin/python services/registry-engine/scripts/seed_hub_mirror.py
```

---

## 4. 실행

```bash
scripts/local-stack.sh start            # 전부 띄우기
scripts/local-stack.sh start core data  # DeployEngine 없이 화면 + 데이터까지
scripts/local-stack.sh status           # 무엇이 떠 있는지
scripts/local-stack.sh stop             # 전부 멈추기
```

띄운 뒤 브라우저에서 http://localhost:8280 을 엽니다.

| 묶음 | 서비스 |
|---|---|
| `core` | registry · front (화면 + 등록) |
| `data` | dataset · preprocessing (의미 매핑 · 전처리 · AI-Ready) |
| `deploy` | deploy-api · deploy-worker · deploy-train · deploy-control · deploy-agent (올리기 검사 · 학습 · 추론) |
| `all` | 위 셋 전부 (아무것도 안 적으면 이것) |

서비스 하나만 다시 띄울 때는 이름을 적습니다: `scripts/local-stack.sh stop registry && scripts/local-stack.sh start registry`

### 로그

로그와 pid 는 `.local/` 아래에 쌓입니다(git 제외).

```bash
scripts/local-stack.sh logs              # 전부 시간순으로 합쳐 보기
scripts/local-stack.sh logs core -f      # 실시간
scripts/local-stack.sh logs --errors     # 경고 · 오류만
scripts/local-stack.sh logs --trace <요청번호>   # 화면 → DeployEngine 을 오간 요청 하나만
```

### 잘 떴는지 확인

```bash
curl -s localhost:8281/health                     # RegistryEngine
curl -s localhost:8282/health                     # DatasetEngine
curl -s localhost:8284/health                     # 전처리 에이전트
curl -s localhost:8280/api/deploy-engine/healthz  # front → DeployEngine 중계
```

---

## 5. 시험

```bash
# RegistryEngine — DB · DeployEngine 이 필요한 통합 시험은 기본으로 빠짐
(cd services/registry-engine && .venv/bin/python -m pytest -q)
#   통합 시험까지: -m pg (AAS_TEST_DATABASE_URL), -m deploy_engine (REGISTRY_TEST_DEPLOY_ENGINE_URL)

# DatasetEngine
(cd services/dataset-engine && poetry run pytest -q)
```

front 는 아직 정해 둔 자동 시험이 없습니다. 화면을 띄워 확인합니다.

---

## 6. 자주 막히는 곳

| 증상 | 확인할 것 |
|---|---|
| `저장소 루트에 .env 가 없다` | 3-3 의 `cp .env.example .env` |
| front 화면이 비거나 503 | `scripts/local-stack.sh logs registry` — 대개 DB 접속 실패. `docker ps` 로 `aiworks-db` 가 떠 있는지 |
| `5432` 포트 충돌 | 로컬 PostgreSQL 과 겹침. 공통 DB 는 55432 를 씀 |
| `localhost` 로 엔진에 연결하지 못함 | IPv6(::1)로 풀릴 수 있음. `.env` 의 주소는 `127.0.0.1` 로 적음 |
| 전처리가 건너뛰어짐 | `PREPROCESSING_AGENT_URL` 이 비었거나 에이전트가 꺼짐. Ollama 가 떠 있는지 |
| 옛 폴더(`services/capability-discovery` 등)가 남아 있음 | 이름을 바꾸기 전의 가상환경 · 캐시만 남은 것. 3-4 대로 새 폴더에 가상환경을 만들고 옛 폴더는 지움 |
