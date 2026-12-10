# model-registry

모델 묶음과 AASX 를 받아 행을 만들고 DE 띄우기 준비를 부른다. 학습 결과 화면에서는 학습 번호 하나로 엔진에서 묶음 · AASX 를 받아 같은 일을 한다(`POST /train-runs/{id}/registration`). AASX 출처: 허브 인스턴스 키로 등록하면 기본(`AAS_HUB_AASX_SOURCE=mirror`)은 서버2 거울(hub_ 표)의 자료로 **우리가 AASX 를 만든다**(`app/aasx_pack.py`). `AAS_HUB_AASX_SOURCE=hub` 면 Hub 에서 받는다(Hub 접속 설정 셋이 다 있어야 하고, 하나라도 비면 `hub_not_configured` 로 실패). 파일 올리기 경로(`POST /aasx-uploads` · `X-Aasx-Sha256`)는 화면에서는 지웠고, 사람 스택 시드(deployengine 0021)와 DE 통합 시험이 쓰므로 남겼다. 짝에는 정해진 데이터셋이 꼭 있어야 한다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/settings.py` | 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 시작을 멈춘다 |
| `app/errors.py` | `RegistrationError(status, code, message, retryable)` |
| `app/store.py` | 객체 저장소(S3 호환). 있나 · 올리기 · 받기(`download`) · 범위 읽기로 열기(`open_ranged`) · 크기 보기(`stat`) · 1 MiB 덩어리로 흘려 읽기(`open_stream`) · 버킷 고르기(`bucket=` — 데이터셋 버킷). input-files 와 같은 꼴. 클라이언트 둘: 올리기 · 받기는 연결 5초 · 읽기 60초 · 다시 둘, 범위 읽기는 연결 2초 · 읽기 2초 · 다시 시도 없음 |
| `app/hub.py` | Hub 경계. `HubClient` 규약 · 설정 셋이 있으면 `HttpHub`(로그인 `POST {base}/login` → 토큰 묶음을 `Authorization: Bearer` 로 · `POST {base}/basyx/instance/download?format=aasx` 로 받기 · 토큰은 메모리에만 · 401 · 403 이면 한 번 다시 로그인) · 하나라도 비면 `UnconfiguredHub` 가 실패 |
| `app/aasx_pack.py` | 서버2 거울의 세 JSON 칸 → environment(`bind_environment`) → AASX 바이트(`pack`). 순수(우리 모듈 중 `errors` 만 가져온다). 먼저 aas_core3 3.1 · 3.0 jsonization 으로 읽히는지만 본다(메타모델 제약 `verify` 는 하지 않고, 자료를 고치지도 않는다). 손으로 zip: 항목 순서 · 시각 1980-01-01 · 만든 체제 0 · 속성 · 압축 없음 · 본문 키 정렬로 같은 자료면 같은 바이트. 첨부 없음 |
| `app/aasx.py` | AASX → AAS JSON(`read_environment`). zip 을 디스크에 풀지 않고, 원본 AAS 를 고치지 않는다. 셸의 administration 판 → `version_label`. `File` 값이 가리키는 패키지 안 파일 하나를 메모리로(`read_supplementary`) |
| `app/nameplate.py` | 서브모델 찾기(`find_submodel`: semanticId 먼저, 그다음 idShort 목록), 명판 일곱 컬렉션 → 일곱 칸(`extract`), URIOfTheProduct(`product_uri`) |
| `app/reference_input.py` | 묶음 zip 의 `reference/input.json` 읽기 · 거르기(`read_from_zip` · `read_for_version`). 규칙은 엔진 `prep/reference.py`(2b0c7a2)와 같다. 순수 |
| `app/dataset.py` | AIDataset 서브모델 → 데이터셋 행 값(`extract`), 내용 해시. 못 쓰면 알림 낱말 |
| `app/annotation.py` | annotation 표(CSV)의 `role=Y` 한 행 → 타깃 행(`read_target`). 문제는 알림 낱말. 라벨 이름 출처(`with_label_names`): 첨부를 읽었으면 그대로 → 첨부가 없거나 못 읽었으면 AAS `Labeled/Classification/Labels` 항목의 `ClassName` 이 모두 「숫자:이름」 꼴일 때만 그 숫자에 이름(`annotation.target.category_names` — 엔진이 읽는 자리) → 그 밖은 이름 없음. 순서로 잇거나 추정하지 않는다. 출처 낱말은 `labeled._registry.label_names_source`(`annotation_csv` · `aas_labels` · `none`) 와 로그 |
| `app/db.py` | 등록 행을 한 트랜잭션에 쓴다(`register_rows`) - 데이터셋과 그 판, 짝을 그 데이터셋으로. 같은 해시에 다섯 jsonb 칸이 모두 같은 판이면 그 판 행은 쓰지 않고 재사용, 아니면 새 판(판 이름은 AAS 글 그대로, 같은 데이터셋에 같은 이름이 이미 있을 때만 ` (2)` 가 붙는다). psycopg 는 이 파일에만 |
| `app/db_read.py` | 올린 판 읽기(`list_registrations` · `get_registration`) · 묶음 객체 (버킷, 키)(`bundle_ref`) · 같은 AAS 의 같은 판으로 등록된 판(`find_by_aas`, 이어하기용 — 묶음 해시를 주면 같은 모델의 판 중 그 해시의 판을 먼저 고른다) - 판 → 모델 → 짝 → AAS → 데이터셋 → 데이터셋의 현재 판. 행마다 그 판 학습 계약이 메타에 있나(`has_train_contract`). psycopg 는 `db.py` · `db_contract.py` 와 이 파일에만 |
| `app/db_hub.py` | Hub 동기화 표 읽기(`list_instances` · `get_environment_columns`) — hub_aas_instance · hub_aas_instance_submodel · hub_sync_state. 연결을 읽기 전용(`default_transaction_read_only=on`)으로 열어 쓰기가 DB 에서 막힌다. psycopg 는 `db.py` · `db_read.py` · `db_contract.py` 와 이 파일에만 |
| `app/db_catalog.py` | 목록 · 상세 화면용 읽기 길(`list_models` · `get_model` · `list_datasets` · `get_dataset` · `list_pairs` · `get_pair`) — ai_model · model_version · ai_dataset · dataset_version · aas_composition · aas_instance · serving_spec. 연결을 읽기 전용으로 열어 쓰기가 DB 에서 막힌다. 판 메타의 `aiworks_train_contract`(학습 계약 거울)는 읽지 않는다 |
| `app/model_card.py` | 머리글 `X-Model-Summary` · `X-Model-Keywords` · `X-Visibility` 검사. 순수 · 상한은 화면 `frontend/lib/register/model-card.ts` 와 같다 |
| `app/aas_values.py` | 저장된 AAS 값 → 화면 글: 여러 말 값 고르기(ko → en → 첫 값) · 담당자 칸 · 묶음 펴기 · 도구별 정보의 알고리즘 · 입력 설명. 순수 |
| `app/catalog_view.py` | 목록 · 상세의 날 값 → 응답 모양(성능 값 · 프레임워크 · 입력 열 · 데이터셋 건수 · AAS environment). 표에 없는 칸은 None · 빈 목록. 순수 |
| `app/hub_view.py` | 허브 표의 날 값 → 응답 모양(`list_body` · `environment_body` — 환경 묶기는 `aasx_pack.bind_environment`) · 동기화 기준 시각 · 멈춤(`sync_view`). 순수 |
| `app/db_contract.py` | 학습 계약 거울 쓰기 · 지우기(`write_train_contract` · `clear_train_contract`) - 짝 → 데이터셋 → 현재 판의 `metadata.aiworks_train_contract["<판 번호>"]`. 판 다시 쓰기 · 새 판 넣기 때 계약 지키기 |
| `app/de.py` | DE 띄우기 준비 부르기(`prepare`) · 판 상태 · 학습 계약 읽기 · 학습 산출 받기(`fetch_artifact`: 임시 파일로 흘리며 해시 · 크기 · 전체 시간 상한) · 학습 = 판 잇기(`link_produced_version`). 엔진 부르기의 httpx 는 이 파일에만(Hub 는 `hub.py` · 입력 파일 넘김은 `inputs_forward.py`). 던지지 않고 결과 꼴로 돌려준다 |
| `app/train_contract.py` | 학습 계약 맞추기 순서(`sync_one`) · 읽기 때 게으른 맞추기(`fill_missing`) · 쓸 값 검사(`check_form`). 어댑터는 인자로 받는다 |
| `app/sync_train_contracts.py` | 전부 맞추기 명령(`uv run python -m app.sync_train_contracts`) |
| `app/register.py` | 등록 순서 · AASX 검사 한 곳(`read_aas`, 등록과 올리기가 같이 부른다) · 올리기(`upload_aasx`). 어댑터를 `Deps` 로 받는다. FastAPI 를 모른다 |
| `app/train_register.py` | 학습 번호로 등록 순서(`register_from_train`) · 엔진 실패 → 서비스 오류 옮기기(`engine_error`). `register.py` 의 AASX 읽기 · 저장소 · 준비 도우미를 쓴다. FastAPI 를 모른다 |
| `app/main.py` | 경로 · 머리글 읽기 · 본문 흘리기 · 오류 → `{"error":{...}}` 바꾸기 |
| `app/logsetup.py` | 로그 꼴(JSON 한 줄) · 요청 ID 그릇 · uvicorn 로거 걸기. input-files 의 같은 파일과 같다 |
| `app/request_id.py` | 요청 ID 미들웨어(순수 ASGI, 가장 바깥). input-files 의 같은 파일과 같다 |
| `app/dataset_card.py` · `app/db_dataset_card.py` | 등록 뒤 데이터셋 개요 · 키워드 · 공개 범위 저장 순서(본문 검사 · 주인 확인) · 쓰기 SQL. 검사는 `model_card.py` 것을 쓴다. psycopg 는 뒤쪽 파일에만 |
| `app/dataset_file.py` · `app/db_dataset_file.py` | 학습 데이터셋 파일 올리기 순서(`upload_dataset` — 꼴 가름 `detect_format` · 저장소에 없을 때만 올림 · storage_object 한 행) · SQL(`upsert_dataset_object` · 등록 때 행 확인 `find_dataset_object` · 내려받기 대상 읽기 `read_download_target`). psycopg 는 뒤쪽 파일에만 |
| `app/training_dataset.py` · `app/db_training_dataset.py` | 학습 데이터셋 잇기(0245) — 열 대조(`decide` · 순수: 기준 입력의 입력 칸 + 타깃 = 올린 csv 의 열) · 엔진 학습 데이터셋 사슬 쓰기(`link_ready_dataset`). psycopg 는 뒤쪽 파일에만 |
| `app/inputs_forward.py` | `POST /inference-inputs` 넘김(0268) — 머리글 넷(`Content-Type` · `Content-Length` · `X-File-Name` · `X-Actor-User-Id`) + 받아들인 요청 ID 를 붙여 본문을 조각 단위로 입력 파일 서비스에 흘리고, 그 응답 코드 · 몸 · `Content-Type` · `Retry-After` 를 그대로 돌려준다. 꺼짐 · 연결 실패 502 · 시간 넘김 504. 본문을 모으지도 디스크에 쓰지도 않는다 |
| `app/download.py` | 파일 내려받기 순서(`open_download` — 판 찾기 → 대상 객체 → 공개 범위 규칙 `check_visibility` → 저장소에서 열기 → 머리글). 공개 범위 규칙은 이 파일 한 곳. FastAPI 를 모른다 |
| `app/audit.py` | `audit_log` 한 행 쓰기(`write_audit`) · detail 허용 목록. psycopg 연결은 부르는 쪽의 것 |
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
| `REGISTRY_LOG_FORMAT` | 로그 꼴. `json`(한 줄) 또는 `text`(되돌림용 평문) | `json` |
| `REGISTRY_LOG_LEVEL` | 로그 수준 | `INFO` |
| `REGISTRY_DB_URL` | psycopg 접속 문자열(필수) | 없음 |
| `REGISTRY_RELAY_TOKEN` | (선택) 서버 사이 비밀 — 화면 서버가 `X-Aiworks-Relay-Token` 으로 같은 값을 보낸다. 값이 있으면 `/health` 말고 모든 길이 이 머리글이 없거나 다를 때 몸통을 읽기 전에 401(`relay.unauthorized`). 비어 있으면 검사를 끄고 뜰 때 「relay token 꺼짐」 한 줄을 남긴다(PC 시험용 · 서버에서는 값을 넣는다). **비밀** — 값은 사람만 서버 env 파일에 넣고 리포 · 로그 · 응답에 나오지 않는다. 코드 `app/relay_token.py`(input-files 와 글자까지 같다) | 없음(검사 꺼짐) |
| `REGISTRY_DE_URL` | DE 주소 | `http://127.0.0.1:8000` |
| `AAS_HUB_MIRROR_DSN` | (선택) 허브 목록 · 환경 읽기 둘(`db_hub`)만 읽을 psycopg 접속 문자열 — 서버2 거울(읽기 전용 로그인). 있으면 그 둘이 이 DSN 으로, 없으면 `REGISTRY_DB_URL`. 다른 읽기 · 쓰기는 늘 `REGISTRY_DB_URL`. 거울에 닿지 못하면 `503 db_unavailable` 로 실패하고 PC 사본으로 돌아가지 않는다. **비밀** — 리포 · 로그 · 오류 · repr 에 값이 나오지 않는다(환경 변수로만) | 없음 |
| `AAS_HUB_AASX_SOURCE` | 허브 인스턴스 등록 때 AASX 를 어디서 얻나. `mirror`(서버2 거울 자료로 우리가 만듦) 또는 `hub`(Hub 에서 받기 — 첨부가 든 AASX 그대로). 빈 값이면 `mirror`. 그 밖의 값이면 변수 이름만 대고 시작을 멈춘다. `hub` 인데 아래 셋(`AAS_HUB_BASE_URL` 또는 `REGISTRY_HUB_URL` · `AAS_HUB_LOGIN_ID` · `AAS_HUB_LOGIN_PW`) 중 비는 것이 있으면 **비는 이름만 대고 시작을 멈춘다**(카드 0155 — 거울로 조용히 돌아가지 않는다). 시작 로그 한 줄 `허브 인스턴스 AASX 출처: hub(Hub 에서 받음)` 또는 `mirror(서버2 사본으로 만듦)`(값 없음). PC 스택은 `start-local -Poc` 가 리포 밖 `hub-mirror.env` 에 셋이 다 있을 때만 `hub` 로 넘긴다 | `mirror` |
| `AAS_HUB_BASE_URL` | Hub 주소. `https://<hub>/api`(nginx 앞) 도 `http://<hub>:8000`(백엔드 직접) 도 된다 — 끝의 `/api` 는 그대로 두고 `/login` · `/basyx/...` 를 붙인다. `http(s)://` 가 아니면 시작을 멈춘다(변수 이름만 대고 값은 적지 않는다) | 빈 값 |
| `AAS_HUB_LOGIN_ID` | Hub 도구 계정 id | 빈 값 |
| `AAS_HUB_LOGIN_PW` | Hub 도구 계정 비밀번호(**비밀** — 서버는 env 파일 0600, PC 는 로컬 `.env` 만. 리포 · 로그 · 결과에 쓰지 않는다) | 빈 값 |
| `REGISTRY_HUB_URL` | `AAS_HUB_BASE_URL` 의 옛 이름(별칭). 둘 다 있으면 `AAS_HUB_BASE_URL` 이 이긴다. 위 셋(주소 · id · 비밀번호) 중 하나라도 비면 Hub 미설정 — `AAS_HUB_AASX_SOURCE=hub` 면 시작을 멈추고, 시작 검사를 거치지 않은 시험 등에서는 등록이 hub_not_configured 로 실패 | 빈 값 |
| `REGISTRY_MODEL_MAX_BYTES` | 모델 묶음 상한 | 500,000,000 바이트 |
| `REGISTRY_DATASET_BUCKET` | 학습 데이터셋 파일 버킷(열쇠는 `sha256/<지문>`). 없으면 첫 사용 때 만든다 | `aas-datasets` |
| `REGISTRY_DATASET_MAX_BYTES` | 올리는 데이터셋 파일 한 개 상한(정수가 아니면 시작을 멈춘다). 넘으면 413 | 1,000,000,000 바이트 |
| `REGISTRY_AASX_MAX_BYTES` | 올리는 AASX 한 개 상한(정수가 아니면 시작을 멈춘다) | 100,000,000 바이트 |
| `REGISTRY_RESTORE_DIR` | 관리자 삭제 전에 되살림 SQL 을 쓰는 폴더. **이미 있는 폴더**여야 하고, 서비스를 다시 켜도 남는 곳(컨테이너면 마운트한 볼륨) · git 밖 · 접근 제한(AAS 내용이 들어간다). 없으면 삭제만 503 `restore_dir_missing` | 없음 |
| `REGISTRY_DE_ARTIFACT_TIMEOUT_SECONDS` | 엔진에서 학습 산출(묶음 · AASX) 하나를 흘려 받는 전체 시간 상한. 0 보다 큰 숫자가 아니면 시작을 멈춘다. 읽기용 2초 상한과 따로다. 크기 상한은 `REGISTRY_MODEL_MAX_BYTES` 를 쓴다 | 120 초 |
| `REGISTRY_INPUTS_URL` | `POST /inference-inputs` 를 넘길 입력 파일 서비스 주소(끝 `/` 는 뗀다). `http(s)://` 가 아니면 시작을 멈춘다 | `http://127.0.0.1:8101` |
| `REGISTRY_INPUTS_TIMEOUT_SECONDS` | 넘김 한 번의 보내기 · 답 기다리기 상한(입력 파일 서비스가 본문을 다 받은 뒤 저장소에 올리고 행을 쓰는 시간까지 든다. 연결은 5초 따로). 0 보다 큰 숫자가 아니면 시작을 멈춘다 | 120 초 |
| `REGISTRY_NAMEPLATE_SEMANTIC_IDS` | 규격 값(IDTA)과 Hub 템플릿 두 꼴(ezmodel-hub SubmodelTemplate · Submodel, 기본으로 받음 — 2026-11-24 실측)에 더해 명판으로 받을 semanticId(쉼표로 가른 목록, 선택) | 빈 값 |
| `REGISTRY_DATASET_SEMANTIC_IDS` | 규격 값(IDTA)과 Hub 템플릿 두 꼴(기본으로 받음)에 더해 데이터셋으로 받을 semanticId(쉼표로 가른 목록, 선택) | 빈 값 |

## 경로

| 경로 | 하는 일 | 성공 |
|---|---|---|
| `GET /health` | 살아 있는지 | 200 |
| `GET /model-registrations?limit=<n>` | 올린 판 목록, `ai_model_version_id` 큰 것부터. `X-Actor-User-Id` 필요(DB 확인은 안 함). limit 1~200 정수, 기본 50, 아니면 400 `bad_request`. 응답 `{"items":[행…]}` | 200 |
| `GET /model-registrations/{version_id}` | 판 하나(행 꼴은 아래). 번호가 양의 정수가 아니면 400 `bad_request`, 없으면 404 `not_found` | 200 |
| `GET /model-registrations/{version_id}/reference-input` | 올린 묶음 zip 안의 `reference/input.json` 을 범위 읽기로 읽어 엔진(`prep/reference.py`, 2b0c7a2)과 같은 규칙으로 거른다. 번호 검사 · 없는 판 404 는 한 건 읽기와 같다. 저장소에 닿지 못하면 503 `store_unavailable` — 범위 읽기의 짧은 상한이라 저장소가 멈춰도 약 2초 안에 답한다(화면 쪽 상한 5초보다 짧게) | 200 |
| `GET /hub-instances?q=&include_deleted=&limit=&offset=` | Hub 동기화 표의 인스턴스 목록(**읽기만**). `X-Actor-User-Id` 필요. `include_deleted` 기본 false(**목록 조건** — `hub_is_deleted='N'` · `hub_status='success'` · 안 사라진 서브모델 줄에 `capa_submodel_type` `AID` 와 `AIMN` 이 둘 다 있음 — 밖은 숨김, true 면 조건을 풀어 다 보임 = 검수용) · limit 1~100 기본 20 · offset 0 이상 · q 는 이름 · AAS id · idShort 에 부분 일치(숫자면 키도). 잘못된 값은 400 `bad_request`. 응답: `{"items":[{"instance_key","name","aas_identifier","aas_id_short","asset_id","platform","updated_at","contains","submodel_count","status","deleted"}],"total","total_not_deleted","limit","offset","sync":{"as_of","stalled","consecutive_failures","last_attempt_at","last_error","newest_hub_updated_at"}}`. 새로 갱신된 것부터. `total` = 조건(include_deleted 면 조건 없이)과 찾기에 맞는 수, `total_not_deleted` = 거르기 전 수(Hub 에서 지워지지 않은 전체 — 찾기 · 조건과 상관없음, 화면 「… 212 건 / 전체 335」 의 뒤 숫자). `asset_id`(첫 셸의 globalAssetId) · `platform`(「ezAAS Hub」 고정) · `contains`(서브모델 표의 capa_submodel_type 모음, 사라진 것 · 빈 값 뺌)는 표에서 유추한 칸이다. `sync.as_of` = hub_sync_state(aas_instance)의 `last_delta_run_at`, `stalled` = 연속 실패 > 0(상태 행이 없으면 둘 다 null) | 200 |
| `GET /catalog/models?limit=&q=` · `GET /catalog/models/{판 번호}` | 모델 목록(`q` 는 이름 또는 태그 한 칸에 그 글이 든 줄만 · 대소문자 안 가림 · `%` `_` 는 글자 그대로 · 앞뒤 빈칸을 떼고 비면 거르지 않음 · 100자를 넘거나 제어 글자가 있으면 400 · 모델마다 마지막 판 · 성능 · 가장 새 짝 · 서빙 준비 상태, **읽기만**) · 판 번호 하나가 속한 모델의 상세(판 목록 · 짝 목록 · 가장 새 AAS `environment`). `algorithm` 은 명판 `KindOfLearning.Algorithm`, 없으면 도구별 정보 묶음의 `Type`(서로 다른 값이 둘이면 비움). `input_notes` 는 `Inputs/Dimension*/Information` 번호 순(엔진 입력 칸과 짝짓지 않음). 상세의 `input_ranges`(있을 때만)는 등록 때 올린 csv · tsv 의 열별 [최소, 최대]. `X-Actor-User-Id` 필요 · limit 1~200 기본 100 · 번호는 양의 정수(아니면 400) · 없으면 404 `not_found`. 모델 줄: `ai_model_id · first_version_id · name · task_type · license · description · tags · version_count · latest_version · framework · algorithm · file_extension · program_language · metrics(숫자만) · input_features · output_notes · dataset · pair · serving · visibility`. 상세의 판 목록에는 판마다 `files: {model: {name, size_bytes, sha256} | null, dataset: {name, size_bytes, sha256, format} | null}` 가 있다(`format` = `storage_object.object_type`, 없으면 `other` · 파일 없는 옛 등록은 `dataset: null`). `visibility`(목록 · 상세 같은 값)는 그 모델 첫 판의 `details._registry.visibility.value`(`public` · `private` · 없거나 낱말 밖이면 null) — 등록만 이 값을 적고 등록은 늘 새 모델을 만들므로 첫 판이 값을 가진 유일한 판이고, 파일 받기가 막는 값과 같다(`catalog_view.effective_visibility` 한 곳). `training_dataset`(처음 등록한 판의 학습 데이터셋이 이어지지 않은 까닭: `{state:"link_failed"}` | `{state:"column_mismatch"}` | `{state:"not_linked", reason}` · 열 이름 · 번호는 싣지 않음 · 이어졌거나 기록이 없으면 null)도 있다. 명판 칸(framework 등)은 마지막 판에 없으면 처음 등록한 판의 값. `metrics` 는 `training_results` 의 숫자 칸과 `HoldoutMetrics`(글자 숫자)에서 건수(rows 등)를 뺀 것. 그 값이 하나도 없으면 명판 `RegressionMetrics` 의 RMSE · MAE · MAPE(「%」 로 적힌 것만) · R2 를 읽고 `metrics_source: "aas"` 를 함께 준다(그 밖에는 null) | 200 |
| `GET /catalog/models/{판 번호}/superseded` | 대신된 판 번호 → 지금 살아 있는 새 판 번호(0289). 같은 AAS 다시 등록이 옛 모델을 숨기고(`ai_model.deleted_at`) 옛 판 `details._registry.superseded_by` 에 새 판 번호를 남긴 것을 읽는다. 새 판이 또 대신됐으면 끝까지 따라간다(최대 10걸음 · 고리는 멈춤). **읽기만** · `X-Actor-User-Id` 필요 · 번호는 양의 정수(아니면 400). 안내할 것이 없으면 모두 같은 404 `not_found` — 살아 있는 판 · 관리자가 지운 판(행이 없다) · 없는 번호 · 새 판이 지워진 줄 · 고리 · 걸음 초과. 응답 `{"superseded_by": N}`. 화면은 `/models/reg-N` 이 404 일 때만 이 길을 부른다 | 200 |
| `GET /catalog/counts` | 모델 · 데이터셋 · 짝의 실제 줄 수 `{models, datasets, pairs}`(**읽기만** · limit 와 상관없음). 지운 줄 · 「미정」 자리 데이터셋 · 그 데이터셋에 걸린 짝은 세지 않는다. `X-Actor-User-Id` 필요 | 200 |
| `GET /catalog/datasets?limit=&q=` · `GET /catalog/datasets/{번호}` | 데이터셋 목록(`q` 는 모델 목록과 같은 찾기 · 대표 판 = 현재 판 또는 마지막 판 · 「미정」 자리 데이터셋은 뺌, **읽기만**) · 상세(판 목록 · 이어진 짝 · AAS `environment`). 칸: `records · columns · file_size_bytes · file_format · labeled · label_classes · target · source · source_license · attribution · contact`(판의 `size_information` · `labeled` · `metadata` · `contact_information` 에서 고른 칸). `target` 은 학습이 쓰는 것과 같은 찾기(`labeled._registry.annotation.target`, 없으면 `metadata` 어느 깊이든 `TargetVariable`). `split_ratio` 는 `size_information.SplitRatio` 글 그대로. 판의 `file_rows` 는 판 메타의 파일 요약, 없으면 그 판에 묶인 모델 판의 것. `contact` 의 여러 말 값은 ko → en → 첫 값, `Email` 묶음은 `EmailAddress`. 상세의 `boundary` 는 수집 조건 묶음을 「묶음 / 칸」 이름으로 편 글(100줄까지). `visibility`(목록 · 상세 같은 값)는 데이터셋 파일 받기가 막는 값이다: 대표 판에 묶인, 지우지 않은 모델의 가장 이른 등록(상세의 받기 판과 같은 고르기)의 `dataset_card.visibility`, 없으면 그 등록의 모델 값, 묶인 등록이 없거나 기록이 없으면 null. 상세의 `visibility_differs` 는 이 데이터셋에 묶인 등록들의 그 값(null 도 한 값)이 둘 이상이면 true — 어느 등록의 값을 따를지는 정하지 않았다(지금은 가장 이른 등록) | 200 |
| `GET /catalog/pairs?limit=` · `GET /catalog/pairs/{짝 번호}` | 짝(aas_composition) 목록 · 상세(짝 줄 + AAS `environment` + 모델 상세 + 데이터셋 상세). AAS 는 맨 위 한 번만 싣는다. AAS 가 없는 짝은 `environment: null` + `environment_omitted: "missing"`, 상한(`REGISTRY_AASX_MAX_BYTES`)을 넘으면 `"too_large"` | 200 |
| `GET /admin/pairs/{모델 버전 번호}/delete-plan` | 관리자(`app_user.role = 'Admin'`, 아니면 403 `admin_only`)만. 그 버전을 지우면 없어지는 표별 행 수 · 막는 까닭 · 계획 지문(**읽기만**). 모델의 마지막 남은 버전이면 짝 · 모델 · 같은 AAS 의 대신된 흔적까지, 아니면 그 버전에 딸린 것만 | 200 |
| `DELETE /admin/pairs/{모델 버전 번호}?fingerprint=` | 관리자만. 잠그고 다시 세어 지문이 다르면 409 `delete_plan_changed`, 막는 까닭(도는 작업 · 켜진 서빙 · 학습으로 생긴 버전 · Hub 참조)이 있으면 409 `delete_blocked`. 되살림 SQL 을 먼저 쓰고 한 트랜잭션에서 지운 뒤 audit_log `pair.delete` 한 행. 객체 저장소 파일 · Hub 표 · audit_log 는 지우지 않는다. 다른 곳이 쓰는 데이터셋 · 객체 행은 남긴다. 되살리기: `psql -v ON_ERROR_STOP=1 -f <파일>` | 200 |
| `GET /hub-instances/{instance_key}/environment?include_deleted=` | 인스턴스 하나의 `aas_shells_json` · `aas_submodels_json` · `aas_concept_desc_json` 을 `{"assetAdministrationShells","submodels","conceptDescriptions"}` 로 묶은 `environment`(**읽기만**). JSON 바이트가 `REGISTRY_AASX_MAX_BYTES` 를 넘으면 `environment: null` + `environment_omitted: "too_large"`(올리기 응답과 같은 꼴). 키가 양의 정수가 아니거나 `include_deleted` 가 true · false 가 아니면 400, 표에 없으면 404 `hub_instance_not_found`. 기본은 목록과 같은 조건 안의 것만 열고, 표에는 있으나 조건 밖(지워짐 · 검증 fail · AID 나 AIMN 없음)이면 404 `hub_instance_not_in_list`. `include_deleted=true` 면 조건 없이 읽힌다(`deleted` 로 알림 — 검수용) | 200 |
| `POST /aasx-uploads` | 본문 = AASX 그대로(raw). 등록과 같은 검사를 하고 통과하면 저장소에만 올린다(행 없음) | 201 |
| `POST /dataset-uploads` | 본문 = 학습 데이터셋 파일 그대로(꼴은 가리지 않는다 · 상한 `REGISTRY_DATASET_MAX_BYTES`). 행위자 → 상한 413 → 본문 흘려 지문 · 크기 → 꼴 가름 → 저장소 `aas-datasets` 에 `sha256/<지문>` 이 없을 때만 올림 → `storage_object` 한 행(`object_type` = 꼴). 같은 파일을 또 올리면 객체 · 행은 한 벌, 응답은 처음 올린 이름 · 꼴. 응답 `{sha256, size_bytes, file_name, format, storage_object_id}`. 빈 파일 400 `empty` · 저장소 멈춤 503 `store_unavailable` | 201 |
| `POST /inference-inputs` | v1 화면의 입력 파일 올리기(0268). 본문 = 입력 파일 그대로. **검사 · 저장은 입력 파일 서비스 몫** — 여기서는 그대로 넘기고 그 답(201 `{storage_object_id, content_hash, size_bytes, reused}` 또는 그쪽 오류)을 코드 · 몸 그대로 돌려준다. 입력 파일 서비스에 닿지 못하면 502 `input.service_unreachable`, 시간을 넘기면 504 `input.service_timeout`(둘 다 재시도 가능) | 입력 파일 서비스의 답 그대로 |
| `POST /model-registrations` | 본문 = 모델 묶음 zip 그대로. 등록 한 번. 데이터셋 파일 머리글 셋(아래)이 있으면 그 파일을 데이터셋 판에 잇는다 | 201 |
| `GET /model-registrations/{version_id}/files/{kind}` | 그 판의 파일을 1 MiB 덩어리로 흘려 보낸다. `kind` = `model`(모델 zip) · `dataset`(그 판이 등록 때 묶은 데이터셋 판의 파일), 그 밖이면 400 `bad_request`. 판이 없으면 404 `not_found` · 데이터셋 파일이 없으면 404 `no_dataset_file` · 저장소에 객체가 없으면 404 `file_missing` · 저장소 멈춤 503 `store_unavailable`. **공개 범위**(`download.py` 한 곳): 모델 파일은 그 모델 첫 판의 `details._registry.visibility`, 데이터셋 파일은 첫 판의 `details._registry.dataset_card.visibility`(없으면 모델 값)를 따르고, `private` 이고 요청한 사람이 등록한 사람이 아니면 403 `not_owner` — 공개이거나 값이 없는 옛 등록은 누구나. **로그인이 생기기 전까지 이름뿐인 통제다**(행위자는 스스로 밝힌 머리글 값). 응답 머리글: `Content-Type` · `Content-Length` · `X-Content-Sha256` · `Content-Disposition: attachment; filename="<ASCII 대체>"; filename*=UTF-8''<퍼센트 인코딩>` | 200 |
| `POST /train-runs/{job_id}/registration` | 학습 번호로 등록 한 번(본문 없음). 엔진에서 AASX · 묶음을 받아 판 · 짝 · 데이터셋을 쓰고, 엔진에 「이 학습 = 그 판」을 잇고, 준비를 부른다(아래 「학습 번호로 등록」). 번호가 양의 정수가 아니면 400 `bad_request` | 새로 만듦 201 · 이미 · 이어서 이음 200 |
| `POST /model-registrations/{version_id}/prepare` | DE 띄우기 준비를 다시 부른다. DE 가 받으면 그 판의 학습 계약 거울을 지운다(판정 뒤 다시 채움) | 202(DE 응답 그대로) |
| `POST /model-registrations/{version_id}/train-contract` | 그 판의 학습 계약을 엔진에서 읽어 데이터셋 판 메타에 맞춰 쓴다(아래 「학습 계약 거울」). `X-Actor-User-Id` 필요. 올린 판이 아니면 404 `not_found`. 응답 `{"ai_model_version_id","status","notice"}` | 200 |
| `POST /model-registrations/{version_id}/dataset-card` | 등록 뒤 데이터셋에 적은 개요 · 키워드 · 공개 범위 저장. 본문 JSON `{"summary"?,"keywords"?,"visibility"?}`(최대 16 KB · 상한 · 낱말은 모델 개요와 같다 · 셋 다 비면 400). `X-Actor-User-Id` 필요, 등록한 사람만(남이면 403 `not_owner`, 없으면 404 `not_found`). 그 판에 `details._registry.dataset_card` 를 통째로 덮어 쓰고(다시 불러도 같은 결과), 데이터셋 행 `description` · `tags` 는 비어 있을 때만 채운다(`license` · `task_type` · 데이터셋 판은 안 건드림). 데이터셋이 없거나 「미정」 이면 409 `no_dataset`. 응답 `{"ai_model_version_id","ai_dataset_id","status"}` | 200 |

DE 가 202 가 아닌 상태로 답하면 다시 부르기는 그 상태와 DE 의 오류 본문을 그대로 돌려준다.

### 머리글 (`POST /aasx-uploads`)

| 머리글 | 필수 | 규칙 |
|---|---|---|
| `X-Actor-User-Id` | 예 | 양의 정수. 아니면 400 `bad_actor`. `app_user` 에 없으면 403 `unknown_actor`(본문을 받기 전에 본다) |
| `X-File-Name` | 아니오 | 정리 뒤 비면 `aas.aasx` |

### 머리글 (`POST /dataset-uploads`)

| 머리글 | 필수 | 규칙 |
|---|---|---|
| `X-Actor-User-Id` | 예 | 양의 정수. 아니면 400 `bad_actor`. `app_user` 에 없으면 403 `unknown_actor`(본문을 받기 전에 본다) |
| `X-File-Name` | 아니오 | URI 인코딩된 UTF-8 · 경로 글자(`/` `\`)와 제어 문자 제거 · 255자까지. 정리 뒤 비면 `dataset.bin`. `storage_object.file_name` 에 남는다 |
| `Content-Type` | 아니오 | `type/subtype` 꼴이면 그대로 저장소 객체와 행에 적고, 아니면 `application/octet-stream` |
| `Content-Length` | 아니오 | 있으면 상한을 먼저 본다(넘으면 본문을 읽지 않고 413) |

### 머리글 (`POST /model-registrations`)

| 머리글 | 필수 | 규칙 |
|---|---|---|
| `X-Actor-User-Id` | 예 | 양의 정수. 아니면 400 `bad_actor` (다시 부르기도 같다) |
| `X-Hub-Instance-Key` | 아니오* | 허브 길. 양의 정수(`[1-9][0-9]{0,17}`)가 아니면 400 `bad_request`. 설정 `AAS_HUB_AASX_SOURCE` 가 `mirror`(기본)면 서버2 거울 자료로 AASX 를 만들고, `hub` 면 Hub 에서 받는다 |
| `X-Aasx-Sha256` | 아니오* | 올리기 길. `POST /aasx-uploads` 가 준 `aasx_sha256`(소문자 hex 64자) |
| `X-Model-Name` | 예 | URI 인코딩된 UTF-8. 제어 문자 제거 · 255자까지. 비면 400 `bad_request` |
| `X-Task-Type` | 예 | 위와 같다 |
| `X-Python-Version` | 아니오 | 있으면 `3.<숫자>` 꼴. 아니면 400 `bad_request`. 있으면 `details._registry.python_version` 에 `{"value","source":"screen"}` 로 둔다 |
| `X-Inference-Fields` | 아니오 | `encodeURIComponent(JSON)` — 다섯 키 `modality` · `output_target` · `output_dimensions` · `problem` · `class_values` 모두 필수, 각각 `{"value","source"}`(source = `aas` · `screen`). 8KB 까지. modality ∈ tabular · image · audio, output_target 1~200자, output_dimensions 이름 1~64개(각 1~128자 · `;` `:` 없음 · 겹침 없음), problem ∈ classification · regression, class_values 는 classification 이면 1~256개(각 1~64자 · `;` 없음 · 겹침 없음), regression 이면 `[]` 만. 아니면 400 `bad_request`(글에 값은 없다). 없으면 옛 호출 그대로. 있으면 `details._registry` 에 다섯 칸을 같은 꼴로 두되 output_dimensions 는 엔진 모양 `[{"name","size":null}]`. 데이터셋 `labeled._registry` 에는 `problem`(화면값이 AAS 판단을 덮음) · `problem_source` · `problem_aas`(AAS 가 고른 낱말 또는 null)와 `annotation.target` 의 `column_name`(+`source`) · classification 이면 `categories`(+`categories_source`)를 두며, 첨부 annotation 표가 준 타깃 이름 · 클래스는 첨부가 이긴다. AAS 에 Labeled 가 없으면 이 키들만으로 만든다 |
| `X-Model-Summary` | 아니오 | 모델 개요. URI 인코딩된 UTF-8 · 500자까지(줄바꿈 · 탭 외 제어 문자 없음). 아니면 400 `bad_request`. `ai_model.description` 에 둔다. 없거나 비면 null |
| `X-Model-Keywords` | 아니오 | `encodeURIComponent(JSON 글 배열)` · 1~10개 · 각 1~30자 · 겹침 없음. 아니면 400 `bad_request`. `ai_model.tags` 에 둔다. 없으면 null |
| `X-Visibility` | 아니오 | `public` · `private`. 아니면 400 `bad_request`. 판 `details._registry.visibility` 에 `{"value","source":"user","actor","at"}` 로 둔다. **파일 받기 · 저장소 둘러보기가 남의 비공개를 403 으로 막는다(`download.check_visibility`) — 목록 · 상세는 거르지 않는다. 로그인이 생기기 전까지 이름뿐인 통제다(행위자는 스스로 밝힌 머리글 값).** 없으면 칸을 두지 않는다 |
| `X-File-Name` | 아니오 | 묶음 파일 이름. 정리 뒤 비면 `model.zip` |
| `X-Dataset-Sha256` | 아니오 | 학습 데이터셋 파일. `POST /dataset-uploads` 가 준 `sha256`(소문자 hex 64자, 아니면 400 `bad_request`). 있으면 행을 쓰기 전에 저장소 `aas-datasets` 의 객체와 `storage_object` 행이 모두 있는지 보고, 하나라도 없으면 400 `dataset_file_not_uploaded`(저장소 멈춤은 503). 있으면 데이터셋 판 `storage`(`s3://<버킷>/<열쇠>`) · `storage_object_id` 를 적는다. 판 다시 쓰기는 **같은 파일일 때만**(파일 없는 판끼리도 같다 · 파일 없는 옛 판은 파일을 실은 등록이 고치지 않고 새 판 ` (2)` 를 만든다). 없으면 지금과 같다(빈 `storage` · NULL) |
| `X-Dataset-Detail-Type` | 아니오 | 등록 2단계의 세부 유형. 퍼센트 인코딩 UTF-8 · 255자까지. 있으면 모델 판 `details._registry.dataset_screen = {detail_type}` 에 둔다. 데이터셋 판 `metadata` 에는 넣지 않는다. `X-Dataset-Task` 는 더 읽지 않는다(보내도 무시) — 데이터셋 적용 과제는 `X-Inference-Fields` 의 `problem`(화면 A4 답) 하나이고, 새 데이터셋 행의 `task_type` 과 `labeled._registry.problem` 이 그 값이다 |

\* 두 머리글 가운데 **정확히 하나**만 있어야 한다. 둘 다 없거나 둘 다 있거나 sha 꼴이 틀리면 400 `bad_request`(저장소 · Hub · DB 를 부르지 않는다).

### 머리글 (`POST /train-runs/{job_id}/registration`)

| 머리글 | 필수 | 규칙 |
|---|---|---|
| `X-Actor-User-Id` | 예 | 양의 정수. 아니면 400 `bad_actor`. `app_user` 에 없으면 403 `unknown_actor`(엔진을 부르기 전에 본다). 엔진에도 그대로 넘긴다(넣은 사람 확인) |
| `X-Model-Name` · `X-Task-Type` | 예 | 올리기 길과 같은 규칙 |

AASX 출처(`X-Hub-Instance-Key` · `X-Aasx-Sha256`) · `X-Python-Version` · `X-Inference-Fields` · `X-File-Name` 은 이 길에서 읽지 않는다.

### 응답 (`POST /train-runs/{job_id}/registration`)

몸통은 `POST /model-registrations` 응답과 같은 칸에 `state` 를 더한 꼴이다.

| state | 상태 | 뜻 | 칸 |
|---|---|---|---|
| `created` | 201 | 판 · 짝 · 데이터셋을 새로 썼다 | 응답 201 과 같다 |
| `resumed` | 200 | 같은 AAS 의 같은 판이 이미 있고 묶음 해시가 같아, 새 행 없이 그 판으로 잇기 · 준비를 이어 했다 | `dataset.aid_version_id` · `version` · `reused` 는 null(행을 쓰지 않아 모른다) |
| `already` | 200 | 엔진이 이 학습은 이미 어떤 판에 이어졌다고 했다. 쓰기 0 · 잇기 0 · 준비 0 | `ai_model_version_id` 만 있고 나머지 칸은 모두 null(`skipped` · `dataset` 포함) |

오류 몸통에는 까닭이 있으면 `reason` 이 더해진다: `{"error":{"code","message","retryable","reason"}}`(`registration.train_not_registrable` 에서만).

### 응답 201 (`POST /aasx-uploads`)

`aasx_sha256` · `size_bytes` · `file_name` · `shell_id` · `version_label` · `aas_version` · `product_uri` · `skipped`(명판에서 못 옮긴 요소) · `dataset`(`{name, version, problem, product_aas_identifier, notes}`) · `environment`(AAS 구조 — 같은 검사가 읽은 `{assetAdministrationShells, submodels, conceptDescriptions}` 를 AAS JSON 그대로. 화면이 옛 트리 뷰어로 그린다. 서버 경로 · 설정 값은 없다). `environment` 를 JSON 으로 쓴 크기가 AASX 올리기 상한(`aasx_max_bytes`)을 넘으면 `environment` 는 null 이고 `environment_omitted: "too_large"` 가 온다(올리기는 그대로 성공 — 화면은 미리 보기 줄만 보인다). 같은 파일을 다시 올려도 저장소에는 한 번만 둔다.

### 응답 201 (`POST /model-registrations`)

`ai_model_id` · `ai_model_version_id` · `aas_composition_id` · `aas_instance_id` · `superseded`(이 등록이 대신한 업로드 검사 실패 판 번호 또는 null — 카드 0262) · `prepare`(`{job_id,status}` 또는 null) · `prepare_error`(null 또는 `{code,status}`) · `skipped`(명판에서 못 옮긴 요소) · `aasx_source`(`hub` = Hub 에서 받음 · `mirror` = 서버2 사본으로 만듦 · `upload` = 올린 파일) · `aasx_sha256` · `aasx_size_bytes`(저장한 AASX 의 해시 · 바이트 수 — 응답에만 싣고 행 · 저장 꼴은 그대로, 카드 0155) · `dataset`(`{ai_dataset_id, aid_version_id, name, version, reused, notes, title}` - `title` 은 이번 등록의 2단계 제목(`X-Dataset-Title` · trim · 없으면 null — 카드 0296: 모델 판 `details._registry.dataset_title` 에도 남고, 목록 · 상세 응답의 `dataset.title` · `dataset_title` · 데이터셋 `title` 이 그 값을 이름과 따로 낸다. `name` 은 저장된 이름 그대로). `version` 은 DB 에 적힌 판 이름이다: AAS 가 준 글 그대로이고, 같은 데이터셋에 같은 이름이 이미 있을 때만 ` (2)` ` (3)` 이 붙는다(재사용이면 그 판의 이름). `notes` 는 알림 낱말) · `training_dataset`(데이터셋 파일이 없으면 null. `{state:"linked", legacy_dataset_id, dataset_build_id, ai_ready_dataset_id, storage_object_id}` | `{state:"column_mismatch", missing:[열 이름], extra:[열 이름]}` | `{state:"not_linked", reason}` | `{state:"link_failed"}`).

`prepare_error` 는 행이 이미 써진 뒤 DE 준비가 실패했다는 뜻이다. 행은 남는다. `code` 가 `registration.de_unreachable` 이면 DE 에 닿지 못한 것(`status` 는 null), `registration.de_rejected` 이면 DE 가 202 가 아닌 `status` 로 답한 것이다. 둘 다 다시 부르기 경로로 재시도한다.

### 응답 200 (`GET .../reference-input`)

`{"ai_model_version_id", "state", "file": "reference/input.json"}` + `ready` 면 `rows`(파일의 줄 목록 그대로), `unreadable` 이면 `reason`. 줄 값은 로그에 남기지 않는다. 오류 코드는 새로 만들지 않는다.

| state | 뜻 |
|---|---|
| `ready` | 파일이 있고 규칙을 통과함 |
| `missing` | 묶음에 그 이름의 항목이 없음 |
| `unreadable` | 읽었으나 못 씀 — `reason` 은 아래 일곱 낱말 중 하나(엔진의 `reference_unreadable` 은 파일 읽기 오류 낱말인데, 여기서는 그 경우가 저장소 오류 503 이거나 `bundle_unreadable` 이라 쓰지 않는다) |

| reason | 뜻 |
|---|---|
| `reference_too_large` | 65,536 바이트 초과(엔진 낱말) |
| `reference_bad_json` | UTF-8 · JSON 이 아니거나 NaN · 무한대 · 중복 열쇠(엔진 낱말) |
| `reference_not_list` | 최상위가 목록이 아님(엔진 낱말) |
| `reference_no_rows` | 빈 목록(엔진 낱말) |
| `bundle_unreadable` | zip 이 깨짐 · 암호 · 모르는 압축 |
| `bundle_not_stored` | 판에 묶음 행이 없음 · 저장소에 객체가 없음 · 버킷이 설정과 다름 |
| `reference_duplicate` | 같은 이름 항목이 둘 이상 |

묶음은 통째로 받지 않고 zip 목차와 그 항목만 범위 GET 으로 받는다. 묶음 전체 해시는 다시 재지 않는다 - 객체 키가 내용 해시이고 등록 서비스만 해시를 잰 뒤 넣기 때문이다. `output.json` 짝 맞추기는 엔진 판정이 이미 본다.

### 읽기 행 꼴 (`GET /model-registrations`)

```
{"ai_model_version_id", "ai_model_id", "name", "task_type", "created_at"(model_version 의 ISO 8601),
 "aas_composition_id", "aas_identifier", "aas_version_label",
 "dataset": {"ai_dataset_id", "name", "product_aas_identifier", "undecided",
             "current_aid_version_id"|null, "current_version"|null},
 "train_contract": {"present", "notice"|null},
 "training_dataset": null | {"state":"linked","ai_ready_dataset_id"} | {"state":"column_mismatch","missing":[…],"extra":[…]}
                          | {"state":"not_linked","reason"} | {"state":"link_failed"}}
```

짝 · AAS 가 없는 판(엔진 학습이 만든 판 등)과 지운 모델의 판은 나오지 않는다. 한 모델에 짝이 여럿이면 가장 나중 짝 하나만 쓴다. `undecided` 는 데이터셋이 「미정」 데이터셋인가. `dataset.current_*` 는 짝이 가리키는 **데이터셋의 지금 판**이다(짝은 판이 아니라 데이터셋을 가리킨다).

### 학습 계약 거울

ReadyDataset 이 고른 모델의 학습 데이터 계약을 공유 DB 에서 읽도록, 엔진 `GET /model-versions/{id}/train-contract` 응답의 `metadata_form` 을 그 판 짝의 데이터셋 **현재 판** `dataset_version.metadata.aiworks_train_contract["<판 번호>"]` 에 그대로 옮겨 쓴다. 값은 다시 짜지 않고, `params`(알고리즘 일반 기본값) · 원래 설정값 · 가중치는 쓰지 않는다.

- **쓰는 조건**: 엔진 준비 잡이 끝났고(succeeded · failed) 계약 출처가 `real` 이고 `metadata_form` 이 있고 검사(`check_form`)를 통과할 때. 같은 값이면 쓰지 않는다(`unchanged`). 학습할 수 없는 판도 엔진이 준 `trainable` · `reason` 그대로 쓴다.
- **맞추는 때 셋**: ① 올리기 결과 화면이 준비 잡 끝을 보면 `POST .../train-contract` ② 목록 · 한 건 읽기에서 계약이 없는 행만 그 자리에서 맞춘다(게으른 맞추기, 한 번 읽기에 2초 상한, 넘으면 다음 읽기로) ③ 전부 맞추기 명령.
- **읽기는 막지 않는다**: 맞추기가 실패해도 읽기 응답은 같은 행 · 200 이다. 행의 `train_contract.notice` 와 로그에 낱말만 남긴다.
- **다시 준비**: DE 가 다시 준비를 받으면 그 판 열쇠를 지운다. 판정이 끝난 뒤 첫 맞추기가 다시 채운다. 엔진 API 로 바로 다시 준비한 판은 명령으로 맞춘다.
- **계약 지키기**: 새 판이 현재 판이 되거나 같은 판을 다시 쓸 때 앞 판들의 계약 사전을 옮겨 적는다(같은 판 번호는 지금 현재 판 것이 이긴다. 이미 같은 값이면 쓰지 않는다). AAS `MetaData` 맨 위에 `aiworks_train_contract` 요소가 있으면 등록을 422 `reserved_key` 로 거절한다.
- **동시에 쓰면**: 같은 판 계약을 둘이 함께 쓰면 행 잠금으로 하나만 쓰고 다른 하나는 `unchanged`(PG 시험이 겹침을 만들어 본다). 같은 데이터셋에 새 판을 넣는 등록과 게으른 맞추기가 겹치면 맞추기가 앞 판에 쓸 수 있다 — 새 현재 판에 그 판 열쇠가 없으므로 다음 읽기가 다시 채운다.
- **알림 낱말**(`train_contract.<낱말>`): `engine_unreachable` 엔진에 닿지 못함 · `engine_rejected` 엔진이 다른 상태로 답함 · `version_not_found` 엔진에 그 판이 없음 · `not_real` 판정 출처가 real 이 아님 · `engine_no_form` 엔진 응답에 `metadata_form` 이 없음(옛 엔진) · `form_invalid` 쓸 값 검사 실패 · `no_dataset` 미정 데이터셋이거나 현재 판이 없음 · `deferred` 읽기의 시간 상한으로 미룸 · `db_error` DB 쓰기 실패 · `sync_failed` 위 낱말로 못 가른 예외(형 이름은 로그에만).

### 학습 번호로 등록 (`POST /train-runs/{job_id}/registration`)

1. 행위자 확인(`require_actor`).
2. 엔진에서 생성 AASX 를 받는다(`GET /train-runs/{id}/artifacts/aasx`, `X-Actor-User-Id` 그대로). 임시 파일로 흘리며 SHA-256 · 크기를 센다(`REGISTRY_MODEL_MAX_BYTES` 를 넘으면 413 `too_large`).
3. 엔진 판정 머리글이 `passed` · `not_set` 이 아니면(허용 목록) **쓰기 전에** 409 `train_not_registrable`. `reason` = 미달이면 `below_threshold`, 머리글이 없거나 모르는 값이면 `verdict_unknown`. 저장소 · DB 쓰기 · 잇기 · 준비는 부르지 않는다(다음 4번의 「이미 이어짐」보다 앞).
4. 머리글 `X-Produced-Model-Version-Id` 가 숫자면 쓰기 0 으로 그 판 번호를 200 `already` 로 돌려준다(묶음은 받지 않는다).
5. 묶음을 받는다(`.../artifacts/bundle`). 받은 두 파일의 해시가 엔진 머리글 `X-Content-SHA256` 와 같아야 한다. 다르거나 엔진이 해시를 말하지 않았으면 502 `artifact_hash_mismatch`(쓰기 전).
6. AASX 를 등록과 같은 함수(`read_aas`)로 읽는다. 같은 오류 코드가 나온다.
7. 묶음 · AASX 를 `sha256/<hex>` 키로 없을 때만 저장소에 올리고, 행을 한 트랜잭션에 쓴다.
   - `aas_already_registered`(409)가 나면 같은 AAS 의 같은 판(셸 id · version_label)을 찾아 그 판의 묶음 해시가 받은 묶음 해시와 같을 때만 새 행 없이 그 판으로 이어 간다(`resumed`). 해시가 다르면 그 409 그대로다.
8. 엔진에 잇는다(`POST /train-runs/{id}/produced-model-version {ai_model_version_id}`). 엔진이 거절하면(409 `not_registrable`) 준비를 부르지 않는다. 행은 남고, 다시 누르면 6~8 로 이어서 잇는다.
9. 준비를 부른다(`prepare`). 준비가 실패해도 응답에 `prepare_error` 로 싣는다(올리기 길과 같다).

엔진 실패는 서비스 낱말로 옮긴다(아래 오류 코드 표). 엔진 오류 몸통에서는 `error.code` 와 `message` 끝 괄호의 `reason=<낱말>` 만 읽고, 몸통을 그대로 돌려주지 않는다. 임시 파일은 끝나면 언제나 지운다.

### 올리기 순서 (`POST /aasx-uploads`)

1. 행위자 확인(`db.actor_exists`) → 본문을 임시 파일로 흘리며 SHA-256 · 크기 세기(상한 · 빈 본문).
2. 등록 3번과 같은 함수(`read_aas`)로 읽는다. 같은 오류 코드가 나온다. 데이터셋이 없으면 422 `dataset_missing`.
3. 통과하면 `sha256/<hex>` 키로 없을 때만 올린다. 행은 쓰지 않는다.

### 등록 순서

1. 본문을 임시 파일로 흘리며 SHA-256 과 크기를 센다(상한 · 빈 본문 검사).
2. AASX 를 얻는다 - 거울 길(기본)은 `deps.hub_environment_columns(키)`(목록 조건 안의 것만 — 밖이면 404 `hub_instance_not_in_list`, 표에 없으면 404 `hub_instance_not_found`)로 세 JSON 칸을 읽어 `aasx_pack.bind_environment` → `pack` 해서 `hub-<키>.aasx` 로 쓴다(읽기 길이 안 이어졌으면 500 `mirror_not_wired`, AAS 꼴로 안 읽히면 422 `mirror_aas_invalid`. 로그에는 키 · 바이트 수 · sha256 만). Hub 길(`AAS_HUB_AASX_SOURCE=hub`)은 `hub.fetch_aasx`, 올리기 길은 `store.download(sha256/<hex>)`(없으면 404 `aasx_not_uploaded`, 받은 파일의 해시가 키와 다르면 422 `aasx_invalid`). 엮는 일은 `register` 만 한다.
3. AASX 를 읽고(`aasx.read_environment`) 명판을 옮긴다(`nameplate.extract` · `product_uri`). 이어 데이터셋을 읽고(`dataset.extract`), `AnnotationFile` 이 있으면 패키지 안 표를 읽어(`aasx.read_supplementary` · `annotation.read_target`) `labeled._registry.annotation` 에 타깃 행(또는 이유 낱말)을 둔다. `annotation.read_annotation` 이 `categories` 의 `값=이름` · `categories@<언어>` 칸 · role P 행을 읽어 `target.category_names`(언어별 이름, 없으면 null) · `annotation.probabilities`(P 행이 있을 때만)에 둔다. 알림 낱말은 `annotation_category_names_mismatch`(그 언어 칸만 버림) · `annotation_category_duplicate`(`categories` 나 언어 칸 안에 같은 값이 두 번 — 이름 표 전체 버림) · `annotation_probability_invalid`(그 P 행만 버림) · `annotation_category_name_too_long`(200자 넘는 이름만 버림). `Classification` 과 `Regression` 이 다 있으면 값이 있는 쪽을 골라(둘이면 고르지 않고 알림 `dataset_problem_ambiguous`) `labeled._registry.problem` 에 `classification` · `regression` · null 로 늘 적는다(`Labeled` 가 있을 때). `AnnotationFile` 은 고른 종류 아래에서만 찾는다. 판 이름은 `Version` Property, 없으면 서브모델 administration, 없으면 `1.0`. `Storage`(Property 글 또는 컬렉션)는 `metadata._registry.aas_storage` 에 둔다. annotation 문제로는 등록을 거절하지 않고 `dataset.notes` 와 로그(낱말만)에 남긴다. 쓸 수 있는 AIDataset 서브모델이 없으면 거절한다(422 `dataset_missing`).
4. 파이썬 판이 있으면 `details._registry` 에 복사해 붙인다(AAS 가 준 키는 고치지 않는다).
5. 묶음과 AASX 를 `sha256/<hex>` 키로, 없을 때만 저장소에 올린다.
6. 행을 한 트랜잭션에 쓴다(`db.register_rows`). `URIOfTheProduct` 로 `ai_dataset` 을 찾아(없으면 만들어) 같은 내용 해시에 다섯 jsonb 칸이 모두 같은 판은 행을 쓰지 않고 그대로 쓰고 아니면 새 `dataset_version` 을 더하며, `current_dataset_version_id` 를 이 판으로 옮기고 짝을 그 데이터셋에 건다. (db 층의 미정 데이터셋 길은 남아 있으나 등록은 더는 쓰지 않는다.)
7. DE 띄우기 준비를 부른다. 실패해도 던지지 않고 응답에 `prepare_error` 로 싣는다.

`dataset_version.storage` 는 데이터셋 파일을 싣지 않은 등록에서는 빈 값이다(`storage_object_id` 는 NULL). 파일을 실은 등록(`X-Dataset-Sha256`)은 새 판에 `s3://<데이터셋 버킷>/sha256/<지문>` 과 `storage_object_id` 를 적는다 — 이미 있는 판 행은 고치지 않는다. 짝(`aas_composition`)이 판이 아니라 데이터셋을 가리키는 코어 표의 한계로, 같은 데이터셋의 다른 판이 뒤에 오면 `current_dataset_version_id` 가 옮겨 간다.
같은 내용 해시여도 jsonb 칸(`labeled` · `size_information` · `metadata` · `contact_information` · `boundary_conditions`) 하나라도 다르면 새 판을 더하고 앞 판 행은 고치지 않는다 - 앞 판을 가리키는 추론 · 학습 작업이 보던 값이 그대로다. `metadata` 는 학습 계약 열쇠와 `_registry.aas_version_label` 을 빼고 견준다. 세부 유형(`dataset_screen`)은 모델 판 `details` 에만 남아 이 판정에 들어가지 않는다. 같은 해시 · 같은 칸이고 파일(`storage_object_id`)도 같으면(둘 다 없음도 같다) 판 행을 쓰지 않는다(학습 계약 사전만 옮겨 적고, 이미 같은 값이면 그것도 쓰지 않는다). 판 이름은 AAS 글 그대로 적는다. 같은 데이터셋에 같은 이름이 이미 있을 때만 ` (2)` ` (3)` … 첫 빈 번호를 붙이고, 그때만 AAS 가 준 원래 이름을 `metadata._registry.aas_version_label` 에 남긴다(판 이름 유일 조건은 코어 표 몫이라 그대로 둔다). 같은 `URIOfTheProduct` 의 등록은 `ai_dataset` 행을 잠가(`FOR UPDATE`) 줄 세워, 같은 이름을 동시에 등록해도 이름이 부딪히지 않는다. 같은 `URIOfTheProduct` 를 처음 동시에 등록하면 `ai_dataset` 이 둘 생길 수 있다(코어 표에 유일 조건이 없다 — 코어팀 몫).

**학습 데이터셋 잇기(0245).** 데이터셋 파일(`X-Dataset-Sha256`)을 실은 등록에서, 올린 csv 의 열이 모델의 입력 칸(묶음 `reference/input.json` 의 열 이름) + 타깃(`labeled._registry.annotation.target.column_name`, 없으면 `TargetVariable`)과 순서 무관하게 정확히 같으면, 등록 행을 쓴 바로 뒤에 엔진이 찾는 사슬 한 줄(`legacy_dataset` → `dataset_build` → `ai_ready_dataset`)을 **한 트랜잭션**에 만든다 — 엔진 `GET /ai-ready-datasets?ai_model_version_id=` 가 그 판의 데이터셋으로 돌려준다. 올리기가 쓴 `storage_object` 행을 그대로 가리키므로 새 객체 · 새 `storage_object` 행은 없다(같은 파일로 판을 더 등록하면 사슬만 판마다 하나씩 는다). 열이 다르거나(`column_mismatch` — 빠진 열 · 넘친 열) 판정할 수 없으면(`not_linked` — 낱말 `summary_missing` · `not_csv` · `columns_unread` · `features_unknown` · `target_unknown` · `target_is_feature` · `not_wired`) 잇지 않고 까닭을 `details._registry.training_dataset` 에 남긴다. 잇다가 실패해도 등록은 끝난다(응답 `link_failed`, 로그에는 예외 종류만). 실패는 같은 칸에 `{state:"link_failed"}` 로도 남긴다(0247 · `mark_link_failed` — 이미 `linked` 인 칸은 덮지 않음 · 이 쓰기마저 실패하면 종류만 로그에 남기고 201 그대로). 이은 사슬의 번호는 같은 칸에 적힌다. 되돌리기: 그 번호로 `ai_ready_dataset` → `dataset_build` → `legacy_dataset` 순으로 지운다(`storage_object` 는 남긴다).

1~4 에서 실패하면 아무것도 올리지 않고 행도 없다. 임시 파일과 받은 AASX 는 언제나 지운다.

## 허브 읽기와 Hub 접속 정보

- 허브 목록 · 구조 길(`/hub-instances`)은 **이 서비스 DB 안의 hub_ 표**를 읽는다. Hub 에 직접 닿지 않으므로 Hub 설정(`AAS_HUB_*`)이 비어도 된다. 표는 엔진 쪽 hubsync 가 채운다 — 그것이 멈추면 목록도 그때까지의 사본이고, 응답 `sync.stalled` 가 그것을 알린다.
- 허브 인스턴스를 **등록**하는 길(`X-Hub-Instance-Key`)은 기본(`AAS_HUB_AASX_SOURCE=mirror`)이 위 표(서버2 거울)의 자료로 우리가 AASX 를 만드는 것이라 Hub 에 닿지 않고 Hub 설정(`AAS_HUB_*`)도 쓰지 않는다. `hub` 로 두면 서비스가 Hub 에서 AASX 를 받아 온다. 아래 Hub 접속 정보는 그때만 쓴다. 설정 셋(`AAS_HUB_BASE_URL` · `AAS_HUB_LOGIN_ID` · `AAS_HUB_LOGIN_PW`)이 다 있으면 `HttpHub` 가, 하나라도 비면 `503 hub_not_configured` 가 난다.
- 키 = 허브 표의 `instance_key`(= Hub 의 `instance_seq`, 양의 정수만 받는다). 받기 요청 몸은 `{name, source:"db", model_key:<키>}` 이다.
- 로그인: Hub 는 로그인 실패도 **HTTP 200** 으로 준다(`{"result":"error","data":""}`). 그래서 `result == "ok"` 이고 `data` 가 객체일 때만 성공으로 본다. 성공 때 `data` 전체(JSON)를 `Authorization: Bearer <JSON>` 으로 쓴다. Hub 는 그 안의 target · 서명 · 만료(exp) · 발급자(iss)를 검사하므로 만료되면 401 이고, 서비스는 한 번만 다시 로그인해 재시도한다(그래도 401 이면 `hub_login_failed`). 토큰은 프로세스 메모리에만 있고 재시작하면 사라진다.
- 받은 파일: 이름은 `hub-<키>.aasx` 로 우리가 정한다(Hub 의 Content-Disposition 은 확장자가 두 번 붙는 버그가 있어 보지 않는다). Content-Type 이 `application/asset-administration-shell-package…` 가 아니면 거절한다. 크기 상한은 `REGISTRY_AASX_MAX_BYTES`(선언된 길이 또는 받는 중). 받는 동안 sha256 을 재서 로그 한 줄(키 · 크기 · sha256, 비밀 없음)로 남기고, 이후는 올린 AASX 와 같은 길(`read_aas` 검사 · 내용 해시 키로 저장 · 행)을 지난다.
- 리다이렉트는 따라가지 않는다(토큰이 다른 주소로 가지 않게). 전체 받기 시간 상한 120초.
- 로그에는 비밀번호 · 토큰 · Hub 가 준 `msg` 를 싣지 않는다(오류 글은 우리 말). 설정 저장 객체의 `repr` 에도 비밀번호가 나오지 않는다.
- 표의 `aasx_download_state` · `aasx_storage_object_id` 는 엔진 쪽이 받아 둔 AASX 를 가리키는 칸이다(지금 전부 none) — 이 길은 쓰지 않는다.

## 로그 꼴 · 요청 ID · 감사

**로그**: 줄마다 JSON 한 줄 `ts · level · service(model-registry) · logger · trace_id · job(늘 -) · event · msg`(예외가 있으면 끝에 `exc`). 필드 · 순서 · 자름(msg 4096 · exc 16384) · 줄바꿈 이스케이프는 엔진 `docs/로그-꼴.md` 와 같다. 루트 로거와 `uvicorn` · `uvicorn.error` · `uvicorn.access` 가 모두 이 꼴로 나온다(uvicorn 은 앱을 import 하기 전에 자기 설정을 걸므로 `app/main.py` 가 import 때 거는 설정이 나중이다). 접근 줄은 경로의 질의 문자열을 지우고 `/health` 의 2xx 는 뺀다. `httpx` · `httpcore` 는 WARNING 부터. `REGISTRY_LOG_FORMAT=text` 면 `시각 수준 [로거] 글`. PG 가 보낸 오류의 글은 값을 실을 수 있어 종류 · SQLSTATE · 제약 · 표 · 칸 이름만 남긴다. 로그에 요청 몸 · 머리글 값 · 입력 값 · 해시 · 파일 이름은 넣지 않는다.

`app/logsetup.py` · `app/request_id.py` 는 input-files 의 같은 이름 파일과 글자까지 같다 — 같이 고친다.

**요청 ID**: `X-Request-ID`(없으면 옛 `X-Trace-Id`)가 UUID(하이픈 36자)이면 소문자로 받고, 아니면 새 UUID 를 만든다. 응답 머리글 `X-Request-ID` 로 돌려주고(500 포함), 그 요청 처리 전체의 로그 줄 `trace_id` 가 된다. 엔진을 부를 때마다(`app/de.py`) 같은 머리글로 넘긴다(요청 밖이면 붙이지 않는다). 화면 서버가 이 머리글을 붙이는 것은 화면 쪽 몫이다 — 오지 않으면 서비스가 새로 만든다.

**감사**: 이 서비스가 스스로 DB 행을 바꾸는 사람 행위는 그 행을 쓰는 같은 트랜잭션에서 `audit_log` 한 행을 남긴다(`app/audit.py`). `actor_kind=user` · 행위자 = 요청의 `X-Actor-User-Id` · `request_id` = 그 요청의 번호 · `result=ok`. `detail` 은 허용 낱말(번호 · 참거짓 · 짧은 코드)만이고 밖의 키 · 값은 `ValueError` 다.

| 길 | action | 대상 | detail |
|---|---|---|---|
| `POST /model-registrations` | `model.register` | `model_version` | 모델 · 데이터셋 · 판 · 짝 · AAS 인스턴스 번호, 데이터셋 다시 씀 여부 |
| `POST /train-runs/{job_id}/registration`(새로 쓸 때만) | `model.register_from_train` | `model_version` | 위와 같음 + 학습 번호 |
| `POST /model-registrations/{id}/train-contract`(실제로 썼을 때만) | `train_contract.sync` | `model_version` | `status=written` |
| `POST /model-registrations/{id}/dataset-card` | `dataset.card` | `model_version` | 데이터셋 번호 · `status=written` |

감사를 남기지 않는 길: `POST /aasx-uploads`(행을 쓰지 않는다 — 저장소에만), `POST .../prepare`(엔진이 행을 쓰고 엔진이 감사를 남긴다), 학습 번호 등록의 이어하기 · 이미 이어짐(행을 쓰지 않는다), 읽기 때 게으른 맞추기 · 전부 맞추기 명령(사람 행위가 아니다). 다시 준비가 받아들여질 때 이 서비스가 지우는 학습 계약 거울(`clear_train_contract`)은 아직 감사에 넣지 않았다.

## 한계

올린 AASX 는 sha256 키로 저장소에 두므로 등록까지 가지 않으면 남는다(같은 내용은 한 객체로 모인다. 치우기는 따로).

읽기 경로 둘은 행위자 머리글만 보고 사용자별로 거르지 않는다 — 모든 사용자의 등록이 보인다(개발 범위. 로그인 · 권한이 오면 거른다).

목록 SQL 은 판마다 「모델의 첫 판」 상관 부분 질의와 「가장 나중 짝」 LATERAL 을 쓴다. 행이 많아지면 `model_version(ai_model_id)` · `aas_composition(ai_model_id)` 색인이 필요하다(코어 표 — 엔진 손 SQL 몫). 지금 규모에서는 문제없다.

## 오류 코드

오류는 `{"error":{"code","message","retryable"}}`. 재시도할 수 있는 오류에는 `Retry-After: 5`.

| 코드 | 상태 | 뜻 |
|---|---|---|
| `registration.bad_actor` | 400 | `X-Actor-User-Id` 가 양의 정수가 아니다 |
| `registration.bad_request` | 400 | 필수 머리글이 없거나, AASX 출처 머리글이 정확히 하나가 아니거나 sha 꼴이 틀렸거나, `X-Python-Version` · `X-Inference-Fields` · `X-Model-Summary` · `X-Model-Keywords` · `X-Visibility` 꼴이 틀렸다 |
| `registration.hub_instance_not_found` | 404 | 그 키의 허브 인스턴스가 동기화 표에 없다(재시도 불가) |
| `registration.not_found` | 404 | 읽기: 그 번호의 올린 판이 없다(재시도 불가) |
| `registration.empty` | 400 | 본문이 비었다 |
| `registration.too_large` | 413 | 묶음이 `REGISTRY_MODEL_MAX_BYTES`(AASX 올리기는 `REGISTRY_AASX_MAX_BYTES`, 데이터셋 올리기는 `REGISTRY_DATASET_MAX_BYTES`)를 넘었다(선언된 길이 또는 흘리는 중). Hub 에서 받는 AASX 도 `REGISTRY_AASX_MAX_BYTES` 를 넘으면 같은 코드다. 학습 번호로 등록에서는 엔진에서 받는 묶음 · AASX 가 `REGISTRY_MODEL_MAX_BYTES` 를 넘은 경우 |
| `registration.store_unavailable` | 503 | 객체 저장소에 닿지 못했다(재시도 가능) |
| `registration.de_unreachable` | 503 | 다시 부르기에서 DE 에 닿지 못했다(재시도 가능). 등록에서는 `prepare_error.code` 로만 나온다. 학습 번호로 등록에서는 엔진 받기 · 잇기에 닿지 못했거나 엔진이 503(`engine.storage_unavailable` · `engine.db_unavailable`)로 답한 경우도 이 낱말이다 |
| `registration.de_rejected` | DE 상태 | DE 가 202 가 아니라고 답했다. 다시 부르기는 DE 본문을 그대로 돌려주고, 등록에서는 `prepare_error.code` 로만 나온다. 학습 번호로 등록에서는 위 표에 없는 엔진 실패를 502 로 옮긴 것이다(재시도 불가) |
| `registration.reserved_key` | 500 | AAS 에서 옮긴 `details` 에 예약 키 `_registry` 가 이미 있다(AAS idShort 는 `_` 로 시작할 수 없어 일어나지 않아야 한다) |
| `registration.mirror_aas_invalid` | 422 | 서버2 거울의 자료가 AAS(3.1 · 3.0)로 읽히지 않는다 — 글에 입력 값 · 예외 글을 싣지 않는다(재시도 불가) |
| `registration.mirror_not_wired` | 500 | 거울 읽기 길(`hub_environment_columns`)이 연결돼 있지 않다 — 코드 · 설정 결함(재시도 불가) |
| `registration.hub_not_configured` | 503 | Hub 접속 설정(주소 · 로그인 id · 비밀번호)이 하나라도 비었다(재시도 불가) |
| `registration.hub_unavailable` | 503 | Hub 에 닿지 못했다 · 받는 도중 끊겼다 · 전체 시간 상한을 넘었다(재시도 가능) |
| `registration.hub_login_failed` | 502 | Hub 로그인이 거절됐다(HTTP 200 + result error 포함) 또는 다시 로그인한 토큰도 Hub 가 받아 주지 않았다(재시도 불가) |
| `registration.hub_download_failed` | 502 | Hub 가 AASX 를 주지 못했다(HTTP 500 JSON 등, 상태 숫자만 글에 싣는다) |
| `registration.hub_bad_response` | 502 | Hub 응답이 AASX 파일이 아니다(Content-Type 이 다르거나 본문이 비었다) |
| `registration.aasx_invalid` | 422 | AASX 를 읽을 수 없다(zip 아님 · 위험한 항목 이름 · 크기 · 명세 부분 · 관계 파일 하나가 풀어서 32 MiB 를 넘음 · 명세 부분 없음 · AAS 3.0/3.1 아님) |
| `registration.aas_shell_count` | 422 | AAS 셸이 정확히 하나가 아니다 |
| `registration.nameplate_missing` | 422 | 받는 semanticId · idShort 목록에 맞는 명판 서브모델이 없다 |
| `registration.nameplate_ambiguous` | 422 | 같은 단계(semanticId 또는 idShort)에서 명판 서브모델이 둘 이상이다 |
| `registration.product_uri_missing` | 422 | 명판에 URIOfTheProduct 값이 없다 |
| `registration.dataset_missing` | 422 | 쓸 수 있는 AIDataset 서브모델이 없다(메시지에 알림 낱말). 짝에는 정해진 데이터셋이 있어야 한다. 재시도 불가 |
| `registration.dataset_file_not_uploaded` | 400 | `X-Dataset-Sha256` 의 파일이 저장소에 없거나 `storage_object` 행이 없다. 먼저 `POST /dataset-uploads` 로 올린다(`dataset_missing` 과 다른 뜻 — 그쪽은 AAS 에 AIDataset 서브모델이 없다) |
| `registration.no_dataset_file` | 404 | 내려받기: 그 판이 묶인 데이터셋 판에 파일이 없다(파일을 싣지 않은 옛 등록) |
| `registration.file_missing` | 404 | 내려받기: 행은 있으나 저장소에 객체가 없거나 우리 버킷이 아니다 |
| `registration.not_owner` | 403 | 내려받기: 비공개 파일을 등록한 사람이 아닌 사람이 받으려 했다(데이터셋 글 저장 · 어긋남 고치기에서도 같은 코드) |
| `registration.dataset_store_not_wired` | 500 | 데이터셋 저장소가 연결돼 있지 않다(서비스 엮기 오류 — 시험 · 개발 때만) |
| `registration.aasx_not_uploaded` | 404 | `X-Aasx-Sha256` 의 AASX 가 저장소에 없다. 먼저 올린다(재시도 불가) |
| `registration.aas_already_registered` | 409 | 같은 AAS 의 같은 판(셸 id · version_label)이 이미 등록돼 있다. AAS 판을 올려 다시 등록한다. 단 화면 등록은 옛 판이 업로드 검사 실패(마지막 검사 failed · 성공 없음) · 뒤 판 없음 · 추론 · 학습 · 서빙 기록 0 이면 409 없이 그 판을 대신한다 — 옛 aas_instance.version_label 을 `<판>~superseded-<행 번호>` 로 바꾸고 옛 모델 deleted_at · 판 details._registry.superseded_by · 감사 `model.supersede`(한 거래, 지우는 행 없음, 0262). 같은 대신하기가 **다른 모델로 잠긴 판**(검사 성공 · 엔진 판정 real · ready 아님 · `source_conflict` 의 `file_extension` 또는 겹치는 이름 없는 `output_names` — `other_model_lock.py`, 화면 `otherModelReason` 과 같은 규칙 · 추론 · 학습 기록 0 · 마지막 검사 대기 아님 — 엔진이 검사 뒤 쓰는 성능 값 model_profile 은 막지 않는다)도 맡는다(0277). 그 판의 서빙이 켜져 있으면(waking · on · sleeping) 대신하지 않고 409 + `reason: serving_on`(서빙을 끈 뒤 다시 등록) |
| `registration.unknown_actor` | 403 | 등록하는 사용자가 app_user 에 없다. 등록은 이 검사를 저장소에 올리기 전에 한다 |
| `registration.bundle_too_many_entries` | 422 | 모델 묶음 zip 의 항목이 10,000 개를 넘는다(올리기 전에 막음 · 재시도 불가). zip 이 아닌 묶음은 여기서 막지 않고 DE 준비가 거른다 |
| `registration.undecided_dataset_missing` | 500 | 「미정」 데이터셋 행이 없다. 마이그레이션을 올린다(재시도 불가) |
| `registration.train_not_registrable` | 409 | 학습 번호로 등록할 수 없다. `reason` 에 까닭: 서비스가 막은 `below_threshold`(문턱 미달 — 쓰기 전) · `verdict_unknown`(판정 머리글 없음 · 모르는 값 — 쓰기 전), 또는 엔진 409 `training.not_registrable` 의 낱말 그대로. 재시도 불가 |
| `registration.train_artifact_missing` | 404 | 엔진 404 `training.artifact_missing` — 그 학습에 후보 묶음 · AASX 가 없다(결과가 아직 없거나 옛 학습) |
| `registration.train_artifact_gone` | 404 | 엔진 404 `training.artifact_gone` — 후보 파일이 정리됐거나 저장소에 없다 |
| `registration.train_not_found` | 404 | 엔진 404 `job.not_found` — 없는 학습이거나 남의 학습 |
| `registration.artifact_hash_mismatch` | 502 | 받은 바이트의 해시가 엔진 `X-Content-SHA256` 와 다르거나 엔진이 해시를 말하지 않았다(재시도 불가) |
| `registration.db_unavailable` | 503 | DB 에 닿지 못했다(재시도 가능) |
| `input.service_unreachable` | 502 | `POST /inference-inputs` 넘김 — 입력 파일 서비스가 꺼졌거나 닿지 못했다 · 중간에 끊겼다(재시도 가능) |
| `input.service_timeout` | 504 | `POST /inference-inputs` 넘김 — 입력 파일 서비스가 `REGISTRY_INPUTS_TIMEOUT_SECONDS` 안에 답하지 않았다(재시도 가능) |
| `input.client_disconnected` | 400 | `POST /inference-inputs` 넘김 — 보낸 쪽이 본문을 다 보내기 전에 끊었다 |
| `registration.db_error` | 500 | DB 쓰기(읽기 경로는 읽기)가 실패했다. 한 트랜잭션이라 행이 남지 않는다 |

## 실행

```
cd services/model-registry
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8102
```

전부 맞추기(올린 판마다 학습 계약 거울을 엔진과 맞춤 · `REGISTRY_DB_URL` 필수 · `REGISTRY_DE_URL` 기본 `http://127.0.0.1:8000`):

```
uv run python -m app.sync_train_contracts --limit 200
```

## 시험

```
uv run pytest -q
```

기본 실행은 단위만 돈다. `pg` · `de` · `real_aasx` · `engine_read` 표시 시험은 `-m` 으로 고른다(`real_aasx` 는 `REGISTRY_TEST_AASX` 에 실제 묶음 AASX 경로, 필요하면 위 두 semanticId 변수를 셸에서 준다). `engine_read` 는 `REGISTRY_ENGINE_PYTHON`(엔진 `.venv` 의 python) · `REGISTRY_ENGINE_SRC`(엔진 리포의 `src`)로 엔진이 옮긴 명판 Range 를 읽는지 본다(엔진은 읽기만). `input_files` 는 진짜 입력 파일 서비스(`services/input-files` 의 `.venv` — 먼저 그곳에서 `uv sync`, 다른 자리면 `REGISTRY_INPUT_FILES_PYTHON`)를 띄워 `POST /inference-inputs` 넘김이 그 서비스의 400 · 413(본문 앞 · 흘리는 중) · 415 를 바이트 그대로 돌려주는지 본다(저장소 · DB 에 닿기 전의 길만). 고른 시험에 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.

### 통합 시험

`uv run pytest -m pg` 는 시험 PG(17)에 새 DB 를 만들어 엔진 `schema.sql`(4f382b1 이후 — 「미정」 데이터셋 행이 들어 있다)을 올리고, 끝나면 DB 를 지운다. 환경 변수 `AAS_TEST_DATABASE_URL`(서버 접속, `127.0.0.1` 로 쓴다)과 `REGISTRY_TEST_SCHEMA_SQL`(엔진 `schema.sql` 경로)이 필요하며, 없으면 변수 이름을 대고 실패한다.

### de 시험

`uv run pytest -m de -q -p no:warnings` 는 실제 엔진 · 등록 서비스(시험 스택)에 대고 「AASX 올리기 → 등록 → 엔진 준비(ready · real) → 깨우기 → 온라인 추론 = 직접 예측 → 재우기」 한 번을 본다. HTTP 로만 부르고, 단계별 걸린 초를 끝에 한 줄로 찍는다. Hub 길 · 화면은 못 본다. 변수가 없으면 이름을 대고 실패한다.

| 변수 | 뜻 |
|---|---|
| `REGISTRY_TEST_SERVICE_URL` | 시험 스택의 등록 서비스 주소 |
| `REGISTRY_TEST_DE_URL` | 시험 스택의 엔진 API 주소 |
| `REGISTRY_TEST_BUNDLE` | 추론 끝 시험만: 모델 묶음 zip (`de_fixture` 가 만든다) |
| `REGISTRY_TEST_FACTS` | 추론 끝 시험만: 따로 물을 줄 · 직접 예측이 든 `facts.json` (`de_fixture` 가 만든다) |
| `REGISTRY_TEST_ACTOR_ID` | 시험 스택 `app_user` 에 있는 사용자 번호 |
| `REGISTRY_TEST_DB_URL` | 학습 계약 끝 시험(`test_de_train_contract.py`)만: 시험 스택 PG — 데이터셋 판 메타를 읽고, 시험용 AI-Ready 씨앗 행을 넣고 지운다 |
| `REGISTRY_TEST_TRAIN_BUNDLE` | 학습 계약 끝 시험만: 엔진이 학습할 수 있는 모델 묶음 zip — catboost AI4I(엔진 PoC 미리 채움 `poc_seed.py` 의 `catboost-binary/bundle.zip`) |
| `REGISTRY_TEST_TRAIN_AASX` | 학습 계약 끝 시험만: 그 묶음과 짝인 AASX 본(같은 폴더 `aas-1.aasx`). 시험이 돌 때마다 셸 id · 명판 제품 URI 만 새로 바꿔 올린다(`de_fixture.reshell_aasx`) |

학습 계약 끝 시험은 「올리기 → 준비(ready · real) → 화면 없이 읽기 한 번에 메타 계약 → 엔진 `metadata_form` = 저장값(맞댄 끝 칸 수 출력) → 한 칸 바꾸면 다시 쓰기가 되돌림 → 바꾼 칸으로 접수가 `training.contract_drift`」를 본다. 추론 끝 시험의 sklearn 묶음은 엔진이 학습 알고리즘으로 잇지 못해(`trainable` false) 접수 맞대기에 닿지 않으므로, 이 시험은 catboost 묶음을 따로 받는다. 엔진이 그 판을 학습할 수 없다고 하면 접수 단계에서 까닭을 대고 실패한다.

묶음 · facts · AASX 만들기(WSL 의 docker 로 엔진 이미지 `aas/bento-sklearn:py3.12` 안에서 학습, 망 없음, 30여 초):

```
uv run python -m tests.integration.de_fixture --out <폴더>
```

`bundle.zip` · `facts.json` · `aas.aasx`(새 판 하나, 브라우저 시험에서 사람이 고를 수 있다)를 쓰고 크기 · sha256 · scikit-learn 판 · 홀드아웃 정확도를 찍는다. 시험은 AASX 를 돌 때마다 새 셸 · 판으로 따로 만든다. 파일은 리포에 넣지 않는다.
