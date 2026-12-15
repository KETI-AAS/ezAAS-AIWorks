# 용어집

AI Works 와 DeployEngine 에서 쓰는 용어와 약어입니다. 문서 · PR · 커밋에 새 약어를 쓰면 여기에 먼저 추가하세요.

화면 문구는 아래 [화면 용어](#화면-용어) 표의 「화면에서 쓰는 말」 하나만 씁니다. 같은 뜻의 다른 말(「쓰지 않는 말」)은 새 화면 · 알림 · 오류 문구에 쓰지 않습니다.

## 화면 용어

| 화면에서 쓰는 말 | 쓰지 않는 말 | 뜻 |
|---|---|---|
| **AI Works** | ezAAS Works, Model Registry, AI Capability Registry, AAS AIWorks | 제품 이름 |
| **학습 조합** | 쌍, 짝, 페어, Pair, 자산 쌍, AI Asset Pair | 데이터셋 하나와 그 데이터로 학습한 모델 하나를 AAS 로 묶은 것. 메뉴 이름은 「AI 학습 조합」. DB 에서는 `aas_composition` |
| **AAS 카탈로그** | 카탈로그 DB | 모델 AAS 를 기준으로 데이터셋 AAS · 학습 조합 · 모델 버전을 모아 보는 화면(`/aas`). 데이터셋 AAS 는 ai-ready 버킷의 `aas.json` 이다 |
| **모델 AAS** | 모델 인스턴스 | 모델을 기술한 AAS. AAS 카탈로그의 기준 |
| **데이터셋 AAS** | | AI-Ready 데이터셋마다 DatasetEngine 이 만드는 AAS(`aas.json`). 대상 모델 AAS · 데이터 이력 · 열 구조를 담는다 |
| **관계 보기** | 지식그래프 화면 | 모델 AAS 를 가운데 두고 데이터 · 학습 조합 · 모델 버전의 관계를 그린 화면(`/aas/graph`) |
| **버전** | 판 | 모델 · 데이터셋의 버전 |
| **작업** | 잡, Job | 학습 · 추론 실행 한 번 |
| **AAS** | Instance, 인스턴스 | 허브에서 가져오는 AAS |
| **모델 정보** | 모델 명판, AI ModelNameplate | 모델 AAS 의 AINAMEPLATE 서브모델(입력 · 출력 · 학습 정보) |
| **데이터셋 정보** | AI Dataset | 데이터셋 AAS 의 AIDATASET 서브모델 |
| **작업 유형** | Task, 태스크 | 분류 · 회귀 같은 모델 과제 종류 |
| **프레임워크** | Framework | |
| **열 맞추기** | 의미 연결, 시맨틱 매핑, Semantic Mapping, 매핑 | 원천 데이터의 열을 모델 입력에 하나씩 연결하는 일(학습 3단계) |
| **열 맞추기 결과** | 매핑 명세, MappingSpec | 확정한 열 맞추기. 같은 모델의 새 데이터에 다시 쓸 수 있다 |
| **추론 준비 검사** | 올리기 검사 | 등록한 모델 버전을 DeployEngine 이 추론할 수 있는지 보는 검사 |
| **통과 기준** | 문턱, 판정 문턱 | 학습 결과를 합격으로 볼 지표 값 |
| **연결하지 못했습니다** | 닿지 못했다 | 서비스에 연결되지 않을 때의 오류 문구 |
| **등록하기** | 등록 완료(누르기 전 버튼) | 등록 버튼 이름. 「등록 완료」는 끝난 뒤에만 쓴다 |
| **이전 단계** | 이전 | 단계 화면의 뒤로 가기 버튼 |

상태 표시는 다섯 가지 색만 씁니다: 중립(회색) · 진행(파랑) · 완료(초록) · 주의(노랑) · 실패(빨강). 색만으로 뜻을 전하지 않고 늘 글자와 함께 씁니다.

## 서비스 · 저장소

| 용어 | 뜻 |
|---|---|
| **AI Works** | 이 저장소(`ezAAS-AIWorks`)이자 전체 서비스 이름. 화면(frontend)과 RegistryEngine · DatasetEngine 을 가지고, 별도 저장소의 DeployEngine 과 함께 동작한다 |
| **RegistryEngine** | AAS 등록, 카탈로그(목록 · 상세 화면이 읽는 값), DeployEngine 에 등록 정보 넘기기를 맡는 서비스. 폴더는 아직 `services/capability-discovery` |
| **DatasetEngine** | 원천 데이터 수집, 의미 매핑, 전처리, AI-Ready 데이터셋 만들기를 맡는 서비스. 폴더는 아직 `services/dataset-orchestration` |
| **DeployEngine** | 학습 · 추론 실행 엔진. 별도 저장소 `KETI-AAS/DeployEngine`. AI Works 구조에서 `services/ai-deploy` 자리에 해당한다. AI Works 문서 · 설정 이름 · 화면에서는 줄이지 않고 **DeployEngine** 으로 쓴다(DeployEngine 저장소 안의 문서와 코드는 **DE** 라고 줄여 쓴다) |
| **DeployEngine API** | AI Works 가 DeployEngine 을 부르는 HTTP API. 계약 문서는 DeployEngine 저장소 `docs/DE-API-계약.md` |
| **connect-de 브랜치** | AI Works 저장소의 원격 브랜치 `connect-de`. DeployEngine 과 연결하기 위한 서비스(`model-registry`, `input-files`)가 들어 있다. 아직 develop 에 병합되지 않았다 |
| **Registry 층** | DeployEngine 문서에서 화면 쪽(AI Works)의 모델 · AAS 등록 부분을 부르는 말. AI Works 에서는 RegistryEngine 이 맡는다 |
| **ModelHub** | AAS 기반 모델 · 데이터셋 저장소. AI Works 는 이 데이터를 미러링해서 쓴다 |
| **RustFS** | S3 호환 객체 저장소. 원천 데이터, AI-Ready 데이터셋, 모델 묶음 파일을 저장한다 |

## 데이터 · 모델

| 용어 | 뜻 |
|---|---|
| **AAS** | Asset Administration Shell. 설비 · 모델 · 데이터셋을 기술하는 표준 디지털 트윈 형식 |
| **AASX** | AAS 를 파일 하나로 묶은 패키지 형식. RegistryEngine 이 JSON 으로 변환한다 |
| **AINAMEPLATE** | 모델의 입력 · 출력 · 학습 정보를 담은 AAS 서브모델. 화면에서는 「모델 정보」 |
| **AIDATASET** | 데이터셋을 기술하는 AAS 서브모델. 화면에서는 「데이터셋 정보」 |
| **학습 조합** | AI 모델과 그 모델에 맞는 데이터셋의 묶음. DB 에서는 `aas_composition` 행이다(예전 이름: 짝 · 쌍 · Pair) |
| **원천 데이터 (레거시 데이터)** | 설비 · MES 등에서 나온 가공 전 데이터. DB 에서는 `legacy_dataset` |
| **시맨틱 매핑 (의미 매핑)** | 모델 입력 요구조건(AAS)과 원천 데이터 컬럼을 의미 기준으로 연결하는 작업. 화면에서는 「열 맞추기」 |
| **매핑 명세 (MappingSpec)** | 확정된 매핑 결과. 어떤 컬럼을 어떤 모델 입력에 어떤 변환으로 연결하는지 적은 것. 같은 모델의 새 데이터에 재사용할 수 있다. 화면에서는 「열 맞추기 결과」 |
| **공통 전처리 / 특화 전처리** | 모든 데이터에 공통으로 하는 정제(결측 · 단위 등) / 모델 · 도메인에 맞춘 처리 |
| **AI-Ready 데이터셋** | 매핑과 전처리를 거쳐 모델 학습 · 추론에 바로 쓸 수 있는 데이터셋. DB 에서는 `ai_ready_dataset` |

## 저장소 버킷 (DatasetEngine)

| 버킷 | 내용 |
|---|---|
| `landing` | 외부 시스템 · 사용자가 직접 넣는 원천. 서비스는 읽기만 한다 |
| `legacy` | ① 원천 데이터: `{upload_id}/original/` 업로드 원본, `{upload_id}/converted/` UTF-8 CSV 사본 |
| `standard` | ② 표준 데이터(열 맞추기 + 공통 전처리): `{model}/{build_id}/data.csv` · `mapping-spec.json` |
| `ai-ready` | ③ AI-Ready 데이터(특화 전처리) + 데이터셋 AAS: `{model}/{dataset_id}/data.csv` · `aas.json` · `mapping-spec.json`. AAS 카탈로그가 읽는 곳 |

버킷 체계는 DatasetEngine `GET /api/v1/catalog/layout` 이 돌려주는 값이 기준이다.

## 공통 규약

| 용어 | 뜻 |
|---|---|
| **X-Request-ID** | 요청마다 붙는 번호. 응답 머리글로 돌려주고 로그의 `trace_id` 와 같다. 오류를 추적할 때 쓴다 |
| **Idempotency-Key** | 같은 요청을 다시 보내도 한 번만 처리되게 하는 키 |
| **503 + Retry-After** | DeployEngine 에서 실패가 아니라 「잠시 뒤 다시」라는 대기 신호 (모델을 깨우는 중 등) |

## front 폴더 (frontend/components)

| 폴더 | 내용 |
|---|---|
| `registry-engine/` | RegistryEngine 을 쓰는 화면: 자산 등록, AI 모델 · AI 데이터셋 목록과 상세, 학습 조합, 저장소 |
| `dataset-engine/` | DatasetEngine 을 쓰는 화면: AI 학습 2 ~ 5단계(데이터 올리기 · 열 맞추기 · 검증 · 자동 전처리) |
| `deploy-engine/` | DeployEngine 을 쓰는 화면: AI 학습 틀과 실행 · 결과, 추론 작업대, 작업 알림 |
| 바로 아래 폴더 | 여러 서비스를 함께 쓰는 화면(`home` · `admin` · `aas-catalog`)과 공통 부품(`ui` · `layout` · `auth` · `works`) |
