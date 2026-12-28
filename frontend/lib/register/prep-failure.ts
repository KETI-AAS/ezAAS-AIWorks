// 추론 준비가 멈췄을 때 「어느 단계에서 · 어느 입력이 · 무엇을 하면 되나」 를 사람 말로 만든다. React 없음.
// 근거: 엔진 관문 순서(prep/gates.py)와 오류 코드 → 입력 표(registry 0343 조사 2장). 코드는 화면에 내지 않고, 접힌 「자세히」 에만 둔다.
// 엔진은 잡 오류에 code · message 와 까닭 낱말(error.detail, prep.* 실패만 · DE 38035d1 부터)을 내보낸다 — 낱말이 오면 쓰고, 안 오면(옛 엔진) 그렇다고 말한다.
// 이미지 짓기 실패는 까닭이 여럿(실행 환경 없음 · 패키지 설치 실패 · 디스크 부족 …)이라 한 글로 「requirements 를 고쳐라」 하지 않는다(0343):
// 까닭 낱말이 오면 그 낱말로, 안 오면 준비 로그(끝 줄 · 줄 없음)로 말할 수 있는 만큼만 말한다.
import { BUILD_REASON_TEXTS, PORT_EXHAUSTED } from "@/lib/deploy-engine/build-reason-words"
import { FIELD_NAME } from "@/lib/register/field-names"
import { launchReasonWord } from "@/lib/register/code-words"
import type { ErrorAction } from "@/lib/register/error-words"
import { detailWords, isTransientPrepFailure } from "@/lib/register/reprepare"
import { failStageIndex, STAGES } from "@/lib/register/prep-watch"

// 입력 이름표(「한국어 (English)」). 칸 이름이 있는 것은 2단계 칸 이름을 그대로 쓴다.
const MODEL = FIELD_NAME.modelFile
const ENTRY = "실행 코드 (Entry)"
const REQUIREMENTS = "패키지 목록 (requirements)"
const INPUT = FIELD_NAME.refInput
const ANSWER = FIELD_NAME.refAnswer
const ENGINE = "AI 엔진 내부 (Engine)"

export type FailureView = {
  /** 멈춘 단계 이름. 어느 단계인지 모르면 null. */
  stage: string | null
  stageIndex: number | null
  /** 문제가 된 입력(들). 입력 탓이 아니거나 모르면 빈 목록. */
  subjects: string[]
  /** 무엇이 문제인가 */
  problem: string
  /** 무엇을 하면 되나 */
  todo: string
  /** 「고치러 가기」: 2단계의 그 칸으로(fix) · 다른 Instance 로(pick) · 없음(null) */
  action: ErrorAction
  /** 일시 원인이라 「다시 준비」 가 의미 있나 */
  transient: boolean
  /** 엔진이 보내 준 까닭 낱말을 풀이한 줄들(아는 것만) */
  reasons: string[]
  /** 엔진이 자세한 까닭을 주면 더 말할 수 있는 자리인데 아직 안 줬나 */
  needsDetail: boolean
  /** 실패 까닭을 짚는 준비 로그 끝 줄(원문 그대로). 쓰지 않았으면 null. */
  logTail: string | null
}

/** 준비 로그에서 실패 안내가 쓰는 것: 끝 줄(원문) · 줄이 하나도 없음(잡이 끝난 뒤 다 읽었을 때만 true). 모르면 넘기지 않는다. */
export type FailureLog = { tail: string | null; empty: boolean }

type Row = { stage: number | null; subjects: string[]; problem: string; todo: string; action: ErrorAction; detail?: boolean }

const model = { kind: "fix", field: "model.file" } as const
const NO_ACTION = null

const ROWS: Readonly<Record<string, Row>> = {
  // 확인 필요로 멈췄다가 관리자가 거절한 판
  "review.rejected": { stage: 0, subjects: [MODEL], problem: "관리자가 이 모델 파일을 확인하고 거절했어요.", todo: "다른 파일로 바꿔 등록해 주세요.", action: model },
  // 묶음 받기(엔진이 올린 묶음을 받아 푸는 단계)
  "prep.model_file_missing": { stage: 0, subjects: [MODEL], problem: "AI 엔진이 이 등록의 모델 파일 기록을 찾지 못했어요.", todo: "모델 파일을 다시 골라 등록해 주세요.", action: model },
  "prep.bundle_unreadable": { stage: 0, subjects: [MODEL], problem: "올린 zip 을 모델 묶음으로 열 수 없었어요. 모델 묶음이 아니거나, 안에 든 파일의 이름 · 자리 · 크기가 맞지 않거나, 암호가 걸렸거나, zip 이 깨졌을 수 있어요.", todo: "실행 파일 entry.py 와 모델 파일을 담은 model 폴더를 맨 위에 두고, 암호 없이 다시 묶어 올려 주세요.", action: model },
  "prep.hash_mismatch": { stage: 0, subjects: [MODEL], problem: "AI 엔진이 받은 파일이 보낸 파일과 달라요. 보내는 사이에 파일이 바뀐 것 같아요.", todo: "파일을 다시 골라 등록해 주세요.", action: model },
  // 1 검사
  "prep.scan_malicious": { stage: 0, subjects: [MODEL, ENTRY], problem: "검사에서 위험한 것으로 본 코드가 있어요. 같은 파일로는 계속 막혀요.", todo: "묶음 안의 코드를 확인하고, 안전한 파일로 바꿔 등록해 주세요.", action: model },
  "prep.scan_unreadable": { stage: 0, subjects: [MODEL], problem: "파일을 끝까지 읽지 못해서 안전한지 확인할 수 없었어요.", todo: "파일이 깨지지 않았는지 확인하고 다시 올려 주세요.", action: model },
  // 2 맞대기
  "prep.cannot_launch": { stage: 1, subjects: [MODEL, ENTRY], problem: "이 묶음은 AI 엔진이 띄울 수 없는 모양이에요. 엔진이 아직 실행하지 못하는 모델 파일이거나, 실행 코드가 없을 수 있어요.", todo: "엔진이 지원하는 모델 파일이나, 실행 코드가 든 묶음으로 바꿔 등록해 주세요.", action: model, detail: true },
  // 3 이미지 짓기
  // 까닭을 모를 때의 글. 까닭 낱말 · 준비 로그가 있으면 아래 BUILD_REASONS · buildFromLog 가 바꾼다.
  "prep.build_failed": { stage: 2, subjects: [REQUIREMENTS, ENGINE], problem: "모델을 돌릴 실행 환경(이미지)을 만들지 못했어요. 패키지 설치가 실패했거나, 이 모델의 프레임워크를 돌릴 실행 환경이 AI 엔진에 없을 수 있어요.", todo: "아래 준비 로그의 끝 줄을 확인해 주세요. 패키지 오류면 묶음 안의 requirements.txt 를 확인해 고쳐 주세요.", action: model, detail: true },
  // 4 시험 실행
  "prep.trial_failed": { stage: 3, subjects: [ENTRY, MODEL], problem: "모델을 시험으로 띄우지 못했어요. 실행 코드에 오류가 있거나, 모델 파일을 읽지 못했을 수 있어요.", todo: "실행 코드와 모델 파일을 확인해 주세요. 아래 로그의 마지막 줄에 단서가 있어요.", action: model, detail: true },
  "prep.opened_files_mismatch": { stage: 3, subjects: [ENTRY, MODEL], problem: "시험에서 연 파일이 올린 파일과 달라요. 실행 코드가 묶음 밖의 파일을 열었을 수 있어요.", todo: "실행 코드가 묶음 안의 모델 파일만 열도록 고쳐 주세요.", action: model, detail: true },
  "prep.agent_lost": { stage: 3, subjects: [ENGINE], problem: "검사를 맡은 실행기가 답하지 않았어요. 올린 파일 탓이 아니라 AI 엔진 쪽의 일시적인 문제예요.", todo: "잠시 뒤 「다시 준비」 를 눌러 보세요.", action: NO_ACTION },
  // 5 출력 확인
  "prep.output_mismatch": { stage: 4, subjects: [INPUT, ANSWER], problem: "시험에서 나온 답이 기준 답과 달라요.", todo: "기준 입력과 기준 답이 짝이 맞는지, 모델이 그 입력에 그 답을 내는지 확인해 주세요.", action: { kind: "fix", field: "model.answer" }, detail: true },
  "prep.reference_missing": { stage: 4, subjects: [ANSWER], problem: "맞대 볼 기준 답이 묶음에 없어요.", todo: "기준 답을 넣어 다시 등록해 주세요.", action: { kind: "fix", field: "model.answer" } },
  "prep.output_unverified": { stage: 4, subjects: [INPUT, ANSWER], problem: "시험에서 나온 답을 기준 답과 맞대어 확인하지 못했어요. 기준 입력 줄 수가 모자라거나 답의 모양이 달라요.", todo: "기준 입력 줄 수와 기준 답의 모양을 확인해 주세요.", action: { kind: "fix", field: "model.input" }, detail: true },
  // 엔진 안쪽
  "prep.gates_pending": { stage: null, subjects: [ENGINE], problem: "끝나지 않은 확인 단계가 있어서 AI 엔진이 성공으로 닫지 못했어요.", todo: "잠시 뒤 다시 열어 보세요. 계속 이러면 관리자에게 알려 주세요.", action: NO_ACTION, detail: true },
  "prep.job_ended": { stage: null, subjects: [ENGINE], problem: "정해진 시간 안에 준비가 끝나지 않아 AI 엔진이 닫았어요.", todo: "관리자에게 알려 주세요. 파일을 줄이면 도움이 될 수 있어요.", action: NO_ACTION },
  "prep.env_conflict": { stage: null, subjects: [ENGINE], problem: "같은 실행 환경 이름에 다른 내용이 이미 있어요. AI 엔진이 덮어쓰지 않고 멈췄어요.", todo: "관리자에게 알려 주세요.", action: NO_ACTION },
  "prep.spec_frozen": { stage: null, subjects: [ENGINE], problem: "관리자가 얼려 둔 명세라서 AI 엔진이 덮어쓰지 않았어요.", todo: "관리자에게 알려 주세요.", action: NO_ACTION },
  "prep.spec_in_use": { stage: null, subjects: [ENGINE], problem: "이 모델이 켜져 있거나 큰 추론이 줄 서 있어서 명세를 바꾸지 못했어요.", todo: "추론이 끝난 뒤에 다시 시도해 주세요.", action: NO_ACTION },
  "prep.spec_conflict": { stage: null, subjects: [ENGINE], problem: "준비하는 사이에 다른 쓰기가 끼어들었어요. 일시적인 충돌이에요.", todo: "잠시 뒤 다시 열어 보고, 계속 이러면 관리자에게 알려 주세요.", action: NO_ACTION },
  // 준비를 맡기는 단계(등록 서버 → AI 엔진). 등록은 저장됐고, 준비는 시작하지 못했다.
  "registration.deploy_engine_unreachable": { stage: null, subjects: [ENGINE], problem: "등록은 저장됐지만 AI 엔진에 연결하지 못해 추론 준비를 시작하지 못했어요.", todo: "잠시 뒤 같은 파일로 다시 등록해 주세요.", action: NO_ACTION },
  "registration.deploy_engine_rejected": { stage: null, subjects: [ENGINE], problem: "AI 엔진이 이 등록의 준비 요청을 받지 않았어요.", todo: "관리자에게 알려 주세요.", action: NO_ACTION },
  "prepare.not_started": { stage: null, subjects: [ENGINE], problem: "AI 엔진에 이 등록의 준비 기록이 없어요. 준비가 시작되지 못한 것 같아요.", todo: "잠시 뒤 같은 파일로 다시 등록해 주세요.", action: NO_ACTION },
}

// 이미지 짓기 까닭 낱말(엔진 ops/execution/agent/build_types.py REASONS · prep/build_gate.py) → 사람 말. 단계는 늘 이미지 짓기.
const RUNNABLE_TOOLS = "CatBoost · XGBoost · LightGBM · scikit-learn · ONNX · PyTorch(실행 코드와 requirements 를 묶음으로 올릴 때)"
const ADMIN = "관리자에게 알려 주세요."
const NOT_REQUIREMENTS = " requirements 문제가 아니에요."
// 기준 이미지가 없는 프레임워크(PyTorch 따위)는 묶음의 requirements 를 AI 엔진 기본 바탕 위에 설치해 띄운다. 그 requirements 가 없거나 비었을 때(엔진 requirements_needed).
// 이미지 짓기 관문에서 build_reason 으로 오는 것이 보통이고, 드물게 시험 관문에서 trial_reason 으로도 온다 — 멈춘 단계는 그 코드(prep.build_failed · prep.trial_failed)가 정한다.
const REQUIREMENTS_NEEDED: Omit<Row, "stage"> = {
  subjects: [MODEL],
  problem: "이 모델의 프레임워크는 AI 엔진에 따로 실행 환경이 없어, 묶음의 requirements.txt 로 설치해야 해요 — requirements 가 없거나 비어 있어요.",
  todo: "실행 코드(entry.py)와 requirements.txt(필요한 패키지와 판, 예: torch==2.x)를 모델 파일과 함께 zip 으로 다시 올려 주세요.",
  action: model,
}
const BUILD_REASONS: Readonly<Record<string, Omit<Row, "stage">>> = {
  ...BUILD_REASON_TEXTS,
  base_missing: { subjects: [ENGINE], problem: `이 모델의 프레임워크를 돌릴 실행 환경(기준 이미지)이 AI 엔진에 없어요 —${NOT_REQUIREMENTS}`, todo: `AI 엔진에 실행 환경이 있는 프레임워크(${RUNNABLE_TOOLS})로 만든 모델을 올리거나, 관리자에게 이 프레임워크의 실행 환경을 요청해 주세요.`, action: model },
  install_failed: { subjects: [REQUIREMENTS], problem: "requirements 에 적은 패키지를 설치하지 못했어요.", todo: "아래 준비 로그의 끝 줄에서 까닭을 확인해 주세요. 없는 패키지 · 버전 충돌이면 requirements.txt 를 고치고, 디스크 부족 같은 AI 엔진 쪽 까닭이면 관리자에게 알려 주세요.", action: model },
  lock_failed: { subjects: [REQUIREMENTS], problem: "requirements 에 적은 패키지들의 버전을 서로 맞출 수 없었어요.", todo: "없는 패키지 · 서로 맞지 않는 버전이 있는지 requirements.txt 를 확인해 고쳐 주세요.", action: model },
  conflicts_base: { subjects: [REQUIREMENTS], problem: "requirements 의 패키지가 실행 환경에 이미 든 패키지와 버전이 부딪혀요.", todo: "그 패키지를 빼거나 실행 환경과 같은 버전으로 맞춰 주세요.", action: model },
  requirements_invalid: { subjects: [REQUIREMENTS], problem: "requirements.txt 를 읽을 수 없어요. 받지 않는 줄(주소 · 옵션 등)이 있거나 파일이 너무 커요.", todo: "패키지 이름==버전 꼴의 줄만 남겨 주세요.", action: model },
  too_large: { subjects: [REQUIREMENTS], problem: "설치한 패키지가 너무 커서 실행 환경을 만들지 못했어요.", todo: `큰 패키지를 줄이거나 ${ADMIN}`, action: model },
  timeout: { subjects: [REQUIREMENTS, ENGINE], problem: "패키지 설치가 정해진 시간 안에 끝나지 않았어요.", todo: `패키지를 줄이거나 ${ADMIN}`, action: model },
  // 엔진은 지금 framework_unknown 을 내지 않는다(기준 이미지가 없는 프레임워크는 requirements 가 있으면 기본 바탕 위에 짓는다). 옛 잡이 아직 이 낱말을 가질 수 있어 남긴다.
  framework_unknown: { subjects: [MODEL], problem: "모델의 프레임워크를 알 수 없어 실행 환경을 고르지 못했어요.", todo: "AAS 의 프레임워크 칸과 모델 파일 꼴을 확인해 주세요.", action: model },
  requirements_needed: REQUIREMENTS_NEEDED,
  python_unknown: { subjects: [MODEL], problem: "파이썬 버전을 알 수 없어 실행 환경을 고르지 못했어요.", todo: "AAS 의 프로그램 언어 칸에 파이썬 버전을 적어 주세요.", action: model },
  image_failed: { subjects: [ENGINE], problem: `AI 엔진이 실행 환경 이미지를 만들다 실패했어요 —${NOT_REQUIREMENTS}`, todo: ADMIN, action: NO_ACTION },
  network_not_isolated: { subjects: [ENGINE], problem: `AI 엔진의 설치 망이 격리되지 않아 설치를 멈췄어요 —${NOT_REQUIREMENTS}`, todo: ADMIN, action: NO_ACTION },
  payload_invalid: { subjects: [ENGINE], problem: "AI 엔진 안에서 설치 요청을 만들지 못했어요.", todo: ADMIN, action: NO_ACTION },
  workspace_failed: { subjects: [ENGINE], problem: "AI 엔진이 작업 폴더를 만들지 못했어요. 올린 파일 탓이 아닌 일시적인 문제예요.", todo: "잠시 뒤 「다시 준비」 를 눌러 보세요.", action: NO_ACTION },
}

// 디스크가 가득 찬 설치 실패(엔진의 설치 임시 공간 — 0343 b2: OSError [Errno 28] No space left on device).
const NO_SPACE = /No space left on device|Errno 28|ENOSPC/i

/** 까닭 낱말이 없을 때 준비 로그로 말할 수 있는 만큼. 말할 것이 없으면 null(기본 글). */
function buildFromLog(log: FailureLog | null | undefined): (Omit<Row, "stage"> & { tail: string | null }) | null {
  if (!log) return null
  if (log.tail && NO_SPACE.test(log.tail))
    return { subjects: [ENGINE], problem: `AI 엔진의 설치 공간이 모자라 패키지를 설치하지 못했어요 —${NOT_REQUIREMENTS}`, todo: `${ADMIN} 아주 큰 패키지(예: torch)를 빼면 지나갈 수도 있어요.`, action: NO_ACTION, tail: log.tail }
  if (log.tail) return { ...BUILD_REASONS.install_failed, problem: "실행 환경을 만드는 중 패키지 설치 단계에서 멈췄어요.", tail: log.tail }
  if (log.empty)
    return {
      subjects: [ENGINE, REQUIREMENTS],
      problem: "패키지 설치를 시작하기 전에 멈췄어요(준비 로그에 줄이 없어요). 이 모델의 프레임워크를 돌릴 실행 환경이 AI 엔진에 없거나, requirements.txt 를 읽지 못했을 수 있어요.",
      todo: `모델이 AI 엔진에 실행 환경이 있는 프레임워크(${RUNNABLE_TOOLS})인지 먼저 확인해 주세요. 맞다면 requirements.txt 를 확인해 주세요.`,
      action: model,
      detail: true,
      tail: null,
    }
  return null
}

const UNKNOWN: Row = { stage: null, subjects: [], problem: "어디서 왜 멈췄는지 AI 엔진이 알려 주지 않았어요.", todo: "같은 파일로는 같은 결과가 나올 수 있어요. 파일을 확인해 고쳐서 다시 등록해 주세요.", action: model, detail: true }

/** 준비 실패 코드(와 엔진이 까닭 낱말을 주면 그것 · 준비 로그) → 사람이 읽는 실패 안내. 모르는 코드도 코드 없이 일반 안내가 된다. */
export function failureView(code: string | null | undefined, detail?: unknown, log?: FailureLog | null): FailureView {
  const base = code && Object.hasOwn(ROWS, code) ? ROWS[code] : UNKNOWN
  const words = detailWords(detail)
  let row: Row = base
  let logTail: string | null = null
  if (code === "prep.trial_failed") {
    // 시험 관문의 까닭 낱말 가운데 말할 수 있는 것은 셋이다(나머지는 기본 글). 멈춘 단계는 시험 실행 그대로.
    if (words.includes("requirements_needed")) row = { stage: base.stage, ...REQUIREMENTS_NEEDED }
    else if (words.includes("port_exhausted")) row = { stage: base.stage, ...PORT_EXHAUSTED }
    // 모델 코드가 모델을 읽다가 예외로 끝남(엔진 0376). 고칠 곳 · 할 일은 기본 글과 같다.
    else if (words.includes("load_failed")) row = { ...base, problem: "모델을 읽는 중 오류가 났어요.", detail: false }
  }
  if (code === "prep.build_failed") {
    // 까닭 낱말이 먼저, 없으면 준비 로그. 디스크 부족은 낱말이 install_failed 여도 로그 끝 줄이 더 정확하다.
    const word = words.find((w) => Object.hasOwn(BUILD_REASONS, w))
    const fromLog = buildFromLog(log)
    const known = word ? { ...BUILD_REASONS[word], tail: log?.tail ?? null } : null
    const pick = known && !(word === "install_failed" && fromLog?.tail && NO_SPACE.test(fromLog.tail)) ? known : (fromLog ?? known)
    if (pick) {
      row = { stage: base.stage, subjects: pick.subjects, problem: pick.problem, todo: pick.todo, action: pick.action, detail: pick.detail }
      logTail = pick.tail
    }
  }
  const idx = row.stage ?? failStageIndex(code)
  const reasons = words.map(launchReasonWord).filter((w): w is string => w !== null)
  return {
    stage: idx === null ? null : STAGES[idx].name,
    stageIndex: idx,
    subjects: row.subjects,
    problem: row.problem,
    todo: row.todo,
    action: row.action,
    transient: isTransientPrepFailure(code, detail),
    reasons,
    needsDetail: row.detail === true && reasons.length === 0,
    logTail,
  }
}

export const NO_DETAIL_LINE = "AI 엔진이 자세한 까닭을 아직 주지 않아요."
export const SAME_RESULT_LINE = "같은 파일로는 같은 결과가 나와요 — 고쳐서 다시 등록해 주세요."
