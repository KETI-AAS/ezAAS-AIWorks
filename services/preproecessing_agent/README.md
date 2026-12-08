# 자동 전처리 에이전트

컬럼 선별이 끝난 데이터를 받아 모델 입력 배열을 만듭니다. 공통 정리는 Python이 수행하고, 모델별 전처리는 Gemma가 Python 함수를 작성해 처리합니다.

## 처리 흐름

| 단계 | 처리 내용 |
| --- | --- |
| 입력 명세 | AAS AIModelNameplate에서 입력 이름·순서·단위와 연결된 정책 파일을 읽습니다. 구조화된 명세 JSON도 사용할 수 있습니다. |
| 프로파일링과 품질 평가 | Python이 데이터 특성을 추출하고, Gemma가 정확성·관련성·완전성·표현 일관성을 평가합니다. |
| 기본 데이터 정리 | 공백과 결측 표기를 정리하고, 해석이 명확한 숫자 표기를 변환합니다. 행을 유지한 채 재프로파일링합니다. |
| 모델 입력 준비 | Gemma가 재프로파일, 태스크, 입력 명세와 정책을 보고 컬럼 매핑, 결측 행 처리, 단위 변환, 윈도잉 등에 필요한 코드를 작성합니다. |
| 격리 실행과 검증 | Docker에서 생성 코드를 실행합니다. Python 검증기가 열 순서, 행 위치, 배열 구조와 독립적으로 확인 가능한 값 조건을 검사합니다. 실패 상세와 직전 코드를 Gemma에 전달해 최대 세 번 실행합니다. |

## 파일별 역할

| 파일 | 역할 |
| --- | --- |
| `main.py` | 입력 명세를 읽고 프로파일링, 품질 평가, 공통 정리, 코드 생성과 결과 저장을 제어합니다. |
| `modules/aas_input_spec.py` | AIModelNameplate의 `Inputs`에서 입력 명세를 추출합니다. IEC 61360 ConceptDescription에서 단위를 읽고, `Preprocessing` 파일의 정책을 가져옵니다. |
| `modules/common_data_profiler.py` | 데이터의 행·열 수, 타입, 결측, 숫자 분포, 예시 값을 추출합니다. |
| `modules/common_cleaning_executor.py` | 원본 행의 위치를 유지하며 공백, 결측 표기와 명확한 숫자 표기를 정리하고 변경 기록을 남깁니다. |
| `operations/common_cleaning_operations.py` | 공백 제거, 결측 표기 통일, 소수점·천 단위 표기 정리와 숫자형 변환 함수입니다. |
| `modules/preprocessing_codegen.py` | 생성 코드의 Docker 실행, 결과 검증, 자동 피드백과 재시도를 담당합니다. 기존 전처리 실행기나 기준 배열을 요구하지 않습니다. |
| `modules/preprocessing_validator.py` | 입력 명세와 출력 배열의 형태, 타입, 유한값, 샘플링 주파수 조건을 확인합니다. |
| `prompts/inspect_data_quality.txt` | 데이터 품질 평가 기준과 출력 형식을 정의합니다. |
| `prompts/ai_preprocessing_codegen.txt` | 생성 함수의 입력과 반환 형식, 전처리 작성 절차, 오류 수정 규칙을 정의합니다. |
| `requirements.txt` | Python 패키지 목록입니다. |

## 실행 설정과 결과

- 호스트에는 Python 3.10 이상, Ollama, 로컬 Docker가 필요합니다. `--codegen-image` 또는 환경 변수 `AIWORKS_CODEGEN_IMAGE`로 Python이 설치된 로컬 이미지를 지정합니다. 프론트엔드에서 호출할 때는 서버 프로세스에 환경 변수를 설정합니다. 컨테이너는 네트워크와 호스트 폴더 마운트 없이 읽기 전용으로 실행합니다.
- `--aas` 또는 `--spec` 중 하나를 지정합니다. `--task`와 새 폴더를 가리키는 `--output`도 필요합니다. 시계열의 실제 수집 주파수는 `--metadata`로 전달합니다.
- 결측 정책이 명시된 경우 Gemma가 이를 적용합니다. 정책이 없으면 Gemma가 결측 처리와 근거를 반환하고, 검증기가 행 위치를 확인합니다. 사용자가 정책을 명시하려면 `--missing-policy`를 사용합니다.
- `generated_preprocessing_*.py`와 `codegen_attempts.json`에 생성 코드와 검증 이력을 저장합니다. `model_input_preparation.json`에는 컬럼 매핑, 제외 행, 검증 범위를 기록합니다. 통과하면 `validation_report.json`과 `model_input.npy`가 저장됩니다.
- 표형 입력은 근거가 있는 값을 행 전체에서 대조하고, 윈도잉 결과는 일부 윈도의 위치와 값을 대조합니다. 변환 공식을 검증기가 확인할 수 없는 단위나 사용자 정의 요구사항은 검증 보고서에 미확인으로 기록합니다.
