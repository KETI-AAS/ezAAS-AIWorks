# 용어집

AI Works 와 DeployEngine 에서 쓰는 용어와 약어입니다. 문서 · PR · 커밋에 새 약어를 쓰면 여기에 먼저 추가하세요.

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
| **AINAMEPLATE (AI 모델 명판)** | 모델의 입력 · 출력 · 학습 정보를 담은 AAS 서브모델 |
| **AIDATASET** | 데이터셋을 기술하는 AAS 서브모델 |
| **짝 (Pair)** | AI 모델과 그 모델에 맞는 데이터셋의 묶음. DB 에서는 `aas_composition` 행이다 |
| **원천 데이터 (레거시 데이터)** | 설비 · MES 등에서 나온 가공 전 데이터. DB 에서는 `legacy_dataset` |
| **시맨틱 매핑 (의미 매핑)** | 모델 입력 요구조건(AAS)과 원천 데이터 컬럼을 의미 기준으로 연결하는 작업 |
| **매핑 명세 (MappingSpec)** | 확정된 매핑 결과. 어떤 컬럼을 어떤 모델 입력에 어떤 변환으로 연결하는지 적은 것. 같은 모델의 새 데이터에 재사용할 수 있다 |
| **공통 전처리 / 특화 전처리** | 모든 데이터에 공통으로 하는 정제(결측 · 단위 등) / 모델 · 도메인에 맞춘 처리 |
| **AI-Ready 데이터셋** | 매핑과 전처리를 거쳐 모델 학습 · 추론에 바로 쓸 수 있는 데이터셋. DB 에서는 `ai_ready_dataset` |

## 저장소 버킷 (DatasetEngine)

| 버킷 | 내용 |
|---|---|
| `landing` | 외부 시스템 · 사용자가 직접 넣는 원천. 서비스는 읽기만 한다 |
| `raw` | 화면에서 업로드한 원본 그대로 (재현 · 감사용) |
| `standardized` | 업로드 파일을 UTF-8 CSV 로 표준화한 표 |
| `ai-ready` | AI-Ready 데이터 + 데이터셋 AAS + 매핑 명세 |

## 공통 규약

| 용어 | 뜻 |
|---|---|
| **X-Request-ID** | 요청마다 붙는 번호. 응답 머리글로 돌려주고 로그의 `trace_id` 와 같다. 오류를 추적할 때 쓴다 |
| **Idempotency-Key** | 같은 요청을 다시 보내도 한 번만 처리되게 하는 키 |
| **503 + Retry-After** | DeployEngine 에서 실패가 아니라 「잠시 뒤 다시」라는 대기 신호 (모델을 깨우는 중 등) |
