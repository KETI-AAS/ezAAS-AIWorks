# input-files

추론 입력 파일(이미지 · 음성 · CSV 표)을 받아 S3 호환 객체 저장소에 올리고 `storage_object` 행을 만든 뒤 그 번호를 돌려준다. 모델 올리기와는 무관하다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/settings.py` | 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 시작을 멈춘다 |
| `app/kinds.py` | 받는 꼴 표(허용 목록 상수 하나) · 첫 바이트 판별 `detect` · 이름 검사. 순수 함수, 새 의존 없음 |
| `app/store.py` | boto3(path 스타일 · s3v4). 버킷 확인 1회, `exists`, `upload` |
| `app/db.py` | `upsert_input_object`. 같은 내용은 첫 행을 재사용, 지워진 표시는 PUT 뒤에 푼다 |
| `app/main.py` | `GET /health`, `POST /inference-inputs` |
| `app/logsetup.py` | 로그 꼴(JSON 한 줄) · 요청 ID 그릇 · uvicorn 로거 걸기. model-registry 의 같은 파일과 같다 |
| `app/request_id.py` | 요청 ID 미들웨어(순수 ASGI, 가장 바깥). model-registry 의 같은 파일과 같다 |
| `app/audit.py` | `audit_log` 한 행 쓰기(`write_audit`) · detail 허용 목록 |
| `tests/` | 가짜 저장소 · 가짜 DB 로 도는 단위 시험 |

## 올리는 규칙

- 본문 = 파일 그대로. 머리글 `X-File-Name`(URI 인코딩), `X-Actor-User-Id`(정수, Next 경로가 서버값으로 붙임). 보낸 쪽 `Content-Type` 은 읽지 않는다 — 저장하는 값은 내용에서 알아낸 꼴의 값이다(아래).
- 본문은 임시 파일로 흘리며 SHA-256 을 센다. 메모리에 모으지 않는다.
- 꼴 검사는 저장소 · DB 에 쓰기 전이다. 본문 앞 4096 바이트가 차면(또는 본문이 끝나면) 판별한다. 거절이 정해지면 그 뒤 조각은 디스크에 쓰지도 해시를 세지도 않고 **끝까지 읽어 버린 뒤** `415` 를 낸다(상한을 넘으면 읽다가 `413`). 일찍 답하면 브라우저 → 중계가 아직 본문을 보내는 중이라 연결이 끊겨 415 가 닿지 않는다(리뷰의 브라우저 실측). 순서: 행위자 400 → 선언 크기 413 → 스트림 중 상한 413 → 빈 파일 400 → 꼴 415. 임시 파일에는 거절된 본문이 4096 바이트를 넘게 쌓이지 않는다.
- 키는 `sha256/<hex 64>`. 객체가 없을 때만 PUT(ContentType = 서버가 본 값), 그 뒤에 행을 쓴다. 이미 있던 행은 첫 행을 쓰되 `content_type` 이 서버 값과 다르면 서버 값으로 맞춘다(같은 바이트는 서버 값이 늘 같다). 파일 이름은 첫 행 것이 남는다.
- 성공 `201 {"storage_object_id","content_hash","size_bytes","reused"}`.
- 오류 `{"error":{"code","message","retryable"}}`: `input.empty` 400, `input.bad_actor` 400, `input.too_large` 413, `input.unsupported_type` 415, `input.store_unavailable` 503, `input.db_unavailable` 503(503 은 `Retry-After: 5`).

## 받는 꼴과 가려지지 않는 것

허용 목록 = `app/kinds.py` 의 `KINDS`. 이름의 마지막 확장자(소문자)가 그 꼴의 확장자가 아니면 거절한다(`.exe` 이름의 PNG). 이름이 없거나 확장자가 없으면 이름 검사는 건너뛴다 — 단 CSV 는 확장자 `.csv` 가 필수다(첫 바이트 표시가 없어 이름이 유일한 증거).

| 꼴 | 확장자 | 저장 content_type | 판별 |
|---|---|---|---|
| PNG | png | image/png | `89 50 4E 47 0D 0A 1A 0A` |
| JPEG | jpg · jpeg | image/jpeg | `FF D8 FF` |
| GIF | gif | image/gif | `GIF87a` · `GIF89a` |
| BMP | bmp | image/bmp | `BM` + 14 번째 바이트 DIB 머리 크기(12 · 40 · 52 · 56 · 64 · 108 · 124) |
| WebP | webp | image/webp | `RIFF` + 8~11 번째 `WEBP` |
| WAV | wav | audio/wav | `RIFF` + 8~11 번째 `WAVE` |
| MP3 | mp3 | audio/mpeg | `ID3`, 또는 프레임 동기(`FF Ex/Fx`, 층 · 비트율 · 표본율 칸이 예약값 아님) |
| FLAC | flac | audio/flac | `fLaC` |
| OGG | ogg | audio/ogg | `OggS` + 첫 쪽 코덱 이름(vorbis · opus · flac · speex) |
| M4A | m4a | audio/mp4 | 4~7 번째 `ftyp` + 상표 `M4A `(화면 목록에 m4b 확장자가 없어 M4B 상표는 받지 않는다) |
| CSV | csv | text/csv | 첫 바이트 없음. 이름이 `.csv` 이고 NUL 없음 + UTF-8(BOM 허용, 앞 4096 바이트 끝에서 글자가 잘려도 통과)이면 **먼저** CSV 로 본다(첫 칸이 `ID3` 인 CSV 가 MP3 로 오판되지 않게). 진짜 MP3 · PNG 는 NUL 이나 UTF-8 실패로 CSV 가 못 된다. CP949 CSV 는 거절 |

**가려지지 않는 것(알고 받아들인 한계).** 첫 바이트 검사가 말하는 것은 「그 꼴로 시작한다」까지다. 안전하다는 보증이 아니고 해독은 엔진의 모델 컨테이너가 한다.
- 머리만 맞고 뒤가 깨진 파일. 안쪽 코덱(압축 WAV 인지 등)도 안 본다.
- **ID3 로 시작하는 FLAC · AAC 는 MP3 로 보인다**(ID3 뒤 본문까지 가려면 태그 크기를 읽어야 하고 4096 바이트 창 밖일 수 있다).
- **앞에 쓰레기가 붙은 MP3** · ID3 없고 프레임 동기가 첫 바이트에 없는 MP3 는 거절된다.
- **M4A 상표 `isom` · `mp42` 는 거절한다** — MP4 영상과 못 갈라서다. 이 상표를 쓰는 실제 m4a 가 막힐 수 있다.
- **WAV 와 다른 RIFF**(AVI · RMI 등)는 8~11 번째 글자로 거절되지만, WAV 이름표를 단 RIFF 안쪽은 안 본다.
- **TIFF 는 목록에 없다** — 헤더 `II*\0` · `MM\0*` 를 카메라 RAW(DNG · CR2 · NEF)와 BigTIFF 가 나눠 쓴다. 화면 목록 · AAS · 저장 행 어디에도 없다. 넣으려면 `KINDS` 한 줄 + `detect` 한 줄이다.
- **CSV 는 글자 파일 전부**를 가리지 못한다(JSON · 스크립트 · HTML 이 이름만 `.csv` 이면 통과). 확장자 없는 글자 파일은 받지 않는다.
- AAS 의 `file_formats` 에 이 목록 밖 확장자가 오면 화면은 통과시키고 서버가 415 를 낸다(지금 그런 AAS 0).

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
| `REGISTRY_RELAY_TOKEN` | (선택) 서버 사이 비밀 — 화면 서버가 `X-Aiworks-Relay-Token` 으로 같은 값을 보낸다. 값이 있으면 `/health` 말고 모든 길이 이 머리글이 없거나 다를 때 몸통을 읽기 전에 401(`relay.unauthorized`). 비어 있으면 검사를 끄고 뜰 때 「relay token 꺼짐」 한 줄을 남긴다(PC 시험용 · 서버에서는 값을 넣는다). **비밀** — 값은 사람만 서버 env 파일에 넣고 리포 · 로그 · 응답에 나오지 않는다. 코드 `app/relay_token.py`(input-files 와 글자까지 같다) | 없음(검사 꺼짐) |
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
