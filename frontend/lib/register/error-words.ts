// 등록 오류를 사람 말로. 표는 이 파일 한 곳이다. React 없음.
// 화면에는 code 도 message 도 내지 않는다 — 아는 code 는 아래 문장, 모르는 code 는 일반 문장이다.
import type { RegError } from "@/lib/data-source/contract"
import type { MissingKey } from "@/lib/register/draft"

/** fix: 2단계의 그 칸으로 · pick: 1단계에서 다른 항목을 · 없음: 다시 눌러 볼 수밖에 */
export type ErrorAction = { kind: "fix"; field: MissingKey } | { kind: "pick" } | null
export type ErrorView = { text: string; action: ErrorAction }

const fix = (field: MissingKey, text: string): ErrorView => ({ text, action: { kind: "fix", field } })
const pick = (text: string): ErrorView => ({ text, action: { kind: "pick" } })
const say = (text: string): ErrorView => ({ text, action: null })

const UNREACHABLE = say("서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.")
const HUB_UNREACHABLE = say("Model Hub 정보를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.")
const AAS_UNREADABLE = pick("이 Model Hub 항목의 AAS 를 읽지 못했어요. 다른 항목을 골라 주세요.")
const ENGINE_UNREACHABLE = say("AI 엔진에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.")
const ENGINE_REJECTED = say("AI 엔진이 이 등록을 받지 않았어요. 입력한 내용과 파일을 확인해 주세요.")
const NO_ACCESS = say("이 계정으로는 등록할 수 없어요. 로그인 상태를 확인해 주세요.")
const DATASET_UPLOAD = fix("dataset.file", "데이터셋 파일을 올리지 못했어요. 파일을 확인하고 다시 골라 주세요.")

export const ERROR_WORDS: Readonly<Record<string, ErrorView>> = {
  "registration.aas_already_registered": pick("이 Model Hub 항목은 이미 등록되어 있어요."),

  "registration.too_large": fix("model.file", "올린 파일이 너무 커요. 더 작은 파일로 바꿔 주세요."),
  "registration.bundle_too_many_entries": fix("model.file", "묶음 안에 파일이 너무 많아요. 필요한 파일만 넣어 다시 묶어 주세요."),
  "registration.empty": fix("model.file", "올린 파일이 비어 있어요. 다른 파일을 골라 주세요."),
  "registration.file_missing": fix("model.file", "모델 파일이 전해지지 않았어요. 파일을 다시 골라 주세요."),
  "registration.artifact_hash_mismatch": fix("model.file", "보내는 사이에 파일이 달라졌어요. 파일을 다시 골라 주세요."),

  "registration.dataset_file_not_uploaded": DATASET_UPLOAD,
  "registration.no_dataset_file": DATASET_UPLOAD,
  "registration.dataset_missing": fix("dataset.title", "데이터셋 정보를 확인하지 못했어요. 데이터셋 이름과 파일을 확인해 주세요."),

  "registration.bad_request": say("등록 서버가 입력한 값을 받지 않았어요. 입력한 내용을 확인해 주세요."),

  "registration.aasx_invalid": AAS_UNREADABLE,
  "registration.aas_shell_count": AAS_UNREADABLE,
  "registration.mirror_aas_invalid": AAS_UNREADABLE,
  "registration.nameplate_missing": AAS_UNREADABLE,
  "registration.nameplate_ambiguous": AAS_UNREADABLE,
  "registration.product_uri_missing": AAS_UNREADABLE,
  "registration.aasx_not_uploaded": AAS_UNREADABLE,
  "registration.hub_instance_not_found": pick("Model Hub에서 이 항목을 찾지 못했어요. 다른 항목을 골라 주세요."),
  "registration.hub_instance_not_in_list": pick("Model Hub에서 이 항목을 찾지 못했어요. 다른 항목을 골라 주세요."),

  "registration.hub_unavailable": HUB_UNREACHABLE,
  "registration.hub_login_failed": HUB_UNREACHABLE,
  "registration.hub_not_configured": HUB_UNREACHABLE,
  "registration.hub_bad_response": HUB_UNREACHABLE,
  "registration.hub_download_failed": HUB_UNREACHABLE,
  "registration.hub_attachments_failed": HUB_UNREACHABLE,
  "hub.bad_shape": HUB_UNREACHABLE,

  "registration.service_unreachable": UNREACHABLE,
  "registration.timeout": say("응답이 늦어요. 잠시 뒤 다시 시도해 주세요."),
  // 서비스가 실제로 내는 이름은 deploy_engine_* 이다. 옛 화면이 적은 de_* 도 받는다.
  "registration.deploy_engine_unreachable": ENGINE_UNREACHABLE,
  "registration.de_unreachable": ENGINE_UNREACHABLE,
  "registration.db_unavailable": UNREACHABLE,
  "registration.store_unavailable": UNREACHABLE,
  "registration.db_error": say("등록 서버에 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요."),
  "registration.deploy_engine_rejected": ENGINE_REJECTED,
  "registration.de_rejected": ENGINE_REJECTED,
  // 화면이 묶음을 만들다 멈춘 경우(send.ts) · 서비스가 AAS 의 예약된 이름을 만난 경우 · 데이터셋이 없는 경우
  "registration.bundle_build_failed": fix("model.file", "묶음을 만들지 못했어요. 모델 파일과 실행 코드를 확인해 다시 골라 주세요."),
  "registration.reserved_key": pick("AAS 에 쓸 수 없는 예약된 이름이 있어요. Model Hub 에서 AAS 를 고치거나 다른 항목을 골라 주세요."),
  "registration.no_dataset": fix("dataset.file", "데이터셋이 아직 없어요. 데이터셋 파일을 올려 주세요."),
  "registration.dataset_store_not_wired": say("아직 등록할 수 없어요. 등록 서버 준비가 끝나지 않았어요."),
  "registration.mirror_not_wired": say("아직 등록할 수 없어요. 등록 서버 준비가 끝나지 않았어요."),
  "registration.not_configured": say("아직 등록할 수 없어요. 등록 서버 주소가 설정되지 않았어요."),
  "registration.not_wired": say("아직 등록할 수 없어요. 등록 서버를 잇기 전이에요."),

  "registration.not_owner": NO_ACCESS,
  "registration.admin_only": NO_ACCESS,
  "registration.unknown_actor": NO_ACCESS,
  "registration.bad_actor": NO_ACCESS,
}

export const UNKNOWN_ERROR: ErrorView = say("등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.")

export function errorView(error: Pick<RegError, "code">): ErrorView {
  return Object.hasOwn(ERROR_WORDS, error.code) ? ERROR_WORDS[error.code] : UNKNOWN_ERROR
}
