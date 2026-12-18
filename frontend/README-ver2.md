# AI Works ver2 화면 — 합친 가지 실행 안내

가지 `feat/ver2-merged-1218` 의 front 를 내 PC 에서 띄우는 법. 이 가지에는 동료 ver2 화면(홈 · 찾아보기 · 상세 · 관리 · 학습 첫 화면 · 전처리 작업대)과 우리 화면(등록 · 추론 · 학습 흐름 · 내 작업)이 함께 들어 있다.

## 1. 필요한 것

| 무엇 | 버전 | 확인 |
|---|---|---|
| Node.js | 20.9 이상(시험은 24.12) | `node -v` |
| pnpm | 잠금 파일이 `pnpm-lock.yaml` 이다. npm 으로는 설치하지 않는다(`npm ci` 는 package-lock 이 없어 멈춤) | `pnpm -v`, 없으면 `corepack enable` |

## 2. 순서 — 화면만 볼 때(뒷단 없음)

```bash
git clone --branch feat/ver2-merged-1218 <저장소 주소> ezAAS-AICapabilityRegistry
cd ezAAS-AICapabilityRegistry/frontend
pnpm install --frozen-lockfile
pnpm dev -p 3000          # http://localhost:3000
```

- `.env` 없이 뜬다. 뒷단이 없으면 각 화면이 「연결 설정이 필요합니다」 · 「연결되지 않았어요」 · 「아직 없음」 안내를 보인다(흰 화면 · 500 없음).
- 빌드만 확인: `pnpm build` 은 `.env` 없이 통과한다. `pnpm start`(운영)는 서비스 주소 셋이 비면 뜨지 않는다 — 화면만 볼 때는 `pnpm dev` 를 쓴다.
- 사내망 다른 PC 에서 개발 서버를 열려면 `pnpm dev -p 3000 -H 0.0.0.0` 와 `AIWORKS_DEV_ORIGINS=<내 PC 주소>`.

## 3. 뒷단을 붙일 때

1. `frontend/.env.example` 을 `frontend/.env.local` 로 복사하고 서비스 주소를 채운다(저장소 루트 `.env` 에 두어도 `pnpm dev` 가 읽는다).
2. 붙일 서비스와 DB:

| 서비스 | 하는 일 | 팀 기본 포트 | 띄우는 곳 |
|---|---|---|---|
| RegistryEngine | 등록 · 카탈로그 · 설명 글(LLM) | 8281 | 이 가지의 `services/registry-engine` |
| DatasetEngine | 데이터 올리기 · 열 맞추기 · 데이터 만들기 · 공통 · 특화 전처리 | 8282 | `services/dataset-engine` |
| DeployEngine | 학습 · 추론 | 8283 | 별도 저장소 DeployEngine |
| 전처리 에이전트(선택) | 공통 · 특화 전처리 카드 내용 | 8284 | `services/dataset-engine/preprocessing-agent` · DatasetEngine 에 `PREPROCESSING_AGENT_URL` |
| PostgreSQL | 세 서비스가 함께 쓰는 DB(스키마 aiworks) | 팀 설정 | 루트 `.env.example` 의 `AIWORKS_DATABASE_URL` |

3. DB 에는 이 가지가 더한 칸이 있다: `database/migrations/registry-engine/` 의 `20261217-*.sql` 한 파일(설명 글 · 데이터 카테고리 칸 여섯)을 먼저 적용한다.
4. 포트를 팀 기본과 다르게 띄웠으면 `.env.local` 의 주소만 바꾸고 재시작한다(서버 설정은 요청 때 읽음).
5. `PREPROCESSING_AGENT_URL` 이 비어 있으면 DatasetEngine 이 공통 · 특화 전처리를 건너뛰고, 작업대 카드 자리에 「공통 · 특화 전처리를 건너뛰었습니다」 한 줄이 나온다.

## 4. 주소와 맡은 쪽

| 주소 | 화면 | 맡은 쪽 | 읽는 뒷단 |
|---|---|---|---|
| `/` | 홈 | 동료 | 등록 |
| `/models` · `/datasets` · `/pairs` | 찾아보기 | 동료 | 등록 |
| `/models/[id]` · `/datasets/[id]` · `/pairs/[id]` | 상세 | 동료 | 등록 |
| `/admin` | 관리 | 동료 | 등록 |
| `/training` | 학습 첫 화면 | 동료 | — |
| `/training/workbench` | 전처리 작업대(1~7단계, 공통 · 특화 전처리 카드) | 동료 | 등록 · 데이터셋 · DeployEngine |
| `/register` | 등록(Hub 항목 고르기 → 묶음 파일 → 정보 → 등록) | 우리 | 등록 |
| `/register/result/[versionId]` | 등록 결과 | 우리 | 등록 |
| `/models/[id]/deploy` | 추론 · 모델 켜기/끄기 | 우리 | DeployEngine |
| `/training/start` | 학습 흐름(모델 → 데이터 → 열 맞춤 → 데이터 만들기 → 학습) | 우리 | 데이터셋 · DeployEngine |
| `/training/runs/[id]` | 학습 결과 · 분석 | 우리 | DeployEngine |
| `/my` | 내 작업 | 우리 | — (실제 자료 읽기 없음, 「아직 없음」) |
| `/concepts` | 개념 실험실 | 우리 | — |
| `/v2/register` | `/register` 로 넘김 | — | — |

## 5. 알려진 빈 곳

- 등록 결과 주소 `/register/result/[versionId]` 는 실제 자료 읽기가 아직 없어 「아직 없음」을 보인다. 등록 직후 화면의 결과는 정상.
- 「모델 끄기」 단추는 추론 화면에서 한 번 추론한 뒤에만 보인다.
- 관리 화면에 쌍 지우기 단추가 없다(뒷단 `DELETE /admin/pairs/{v}` 는 있음).
- 모델 상세의 「모델 설명」은 사람이 쓴 개요 대신 LLM 요약을 보인다(사람 개요는 쌍 상세 「기본 정보」에 있음).
- LLM 설명 글은 RegistryEngine 의 `REGISTRY_OLLAMA_URL` 이 닿을 때만 채워진다. 닿지 않으면 칸이 빈 채로 등록된다.
- 화면 일부 글이 영어로 남아 있다. 프레임워크 글은 AAS 에 적힌 글을 그대로 보인다(AAS 가 틀리면 화면도 틀림 — 예: CatBoost 모델에 「scikit-learn 1.7」).
- `next.config.mjs` 의 `typescript.ignoreBuildErrors: true` 는 처음 front 를 만들 때부터 있던 설정이다. `tsc --noEmit` 은 앱 코드 0, 시험 파일 타입(vitest · playwright) 45.
- 뒷단 없이 띄우면 머리글의 작업 알림이 `/api/admin/jobs` 를 주기적으로 불러 콘솔에 503 이 쌓인다(화면은 정상).
- 로컬에서 `/_vercel/insights/script.js` 404 가 콘솔에 찍힌다(분석 스크립트, 동작 영향 없음).

## 6. 이 가지의 커밋(12-17 ~ 12-18)

| 커밋 | 내용 |
|---|---|
| `b9a366bd` | 동료: LLM 설명 · 데이터 카테고리 DB 칸, 등록 화면 데이터 카테고리 저장 |
| `825df527` | 우리 ver2 실제 연결 가지(`44cdb8c8`)를 동료 ver2-on-develop(`b9a366bd`) 위에 합침 |
| `51a2619c` | 합친 뒤 시험 17 고침 |
| `efb29495` | 동료 화면으로 바뀐 홈 · 찾아보기 · 짝 상세의 견본/실제 비교 시험 4 를 지움 |
| `0a31f8b1` | 운영 빌드와 사내망 주소 접속에서 나던 런타임 오류 셋 |
| `76370821` | `/register` 를 우리 등록 화면으로 |
| `f85da336` | 전처리 작업대를 `/training/workbench` 로 다시 열기 |
| (이 커밋) | 새 클론 실행 안내 · `.env.example` 전부 · 개발 서버 127.0.0.1 허용 |

시험: `node --test scripts/*.test.mjs`(377).
