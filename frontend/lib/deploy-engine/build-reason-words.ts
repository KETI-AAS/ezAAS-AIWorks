// 이미지 짓기 실패 까닭 셋(엔진 0357 이 새로 가른 낱말) → 사람 말. 순수 모듈.
// 낱말 근거: 엔진 ops/execution/agent/build/build_types.py REASONS · classify_stage_failure. 엔진은 한 실패에 까닭 하나만 싣는다(install_failed · lock_failed 대신 온다).
// 꼴은 lib/register/prep-failure.ts 의 BUILD_REASONS 한 줄과 같다 — 그 표에 펼쳐 넣으면 등록 결과 화면에 보인다. 붙이는 일은 등록 화면 쪽 몫이다.
import type { ErrorAction } from "@/lib/register/error-words"

export type BuildReasonText = {
  /** 문제가 된 입력(들). 이름표는 prep-failure.ts 와 같은 글. */
  subjects: string[]
  /** 무엇이 문제인가 */
  problem: string
  /** 무엇을 하면 되나 */
  todo: string
  action: ErrorAction
}

const REQUIREMENTS = "패키지 목록 (requirements)"
const ENGINE = "AI 엔진 내부 (Engine)"
const FIX_FILE: ErrorAction = { kind: "fix", field: "model.file" }

export const BUILD_REASON_TEXTS: Readonly<Record<"package_not_found" | "no_wheel" | "index_unreachable", BuildReasonText>> = {
  package_not_found: {
    subjects: [REQUIREMENTS],
    problem: "requirements 에 적은 패키지 이름이나 버전을 찾을 수 없어요.",
    todo: "이름에 오타가 없는지, 그 버전이 실제로 있는지 확인해 requirements.txt 를 고친 뒤 다시 올려 주세요.",
    action: FIX_FILE,
  },
  no_wheel: {
    subjects: [REQUIREMENTS],
    problem: "requirements 에 적은 패키지 중에 AI 엔진의 실행 환경에 맞는 설치 파일(wheel)이 없는 것이 있어요.",
    todo: "AI 엔진은 wheel 로만 설치해요. 이 파이썬 버전용 wheel 이 있는 다른 버전이나 다른 패키지로 바꿔 다시 올려 주세요.",
    action: FIX_FILE,
  },
  index_unreachable: {
    subjects: [ENGINE],
    problem: "AI 엔진이 패키지를 내려받는 곳에 연결하지 못했어요 — requirements 문제가 아니에요.",
    todo: "잠시 뒤 「다시 준비」 를 눌러 보세요. 계속 이러면 관리자에게 알려 주세요.",
    action: null,
  },
}

/** 시험 띄우기(시험 관문)가 trial_reason 으로 보내는 까닭(엔진 0369). 이미지 짓기 까닭이 아니라 위 표에 넣지 않는다. */
export const PORT_EXHAUSTED: BuildReasonText = {
  subjects: [ENGINE],
  problem: "모델을 시험할 포트를 네 번 골랐지만 모두 다른 프로그램이 쓰고 있었습니다.",
  todo: "잠시 뒤 「다시 준비」 를 누르거나 다시 올려 주세요.",
  action: null,
}

/** 잠깐의 장애라 같은 파일로 「다시 준비」 가 뜻있는 것. lib/register/reprepare.ts 의 TRANSIENT_REASONS 에 더한다. port_exhausted 는 시험 관문의 까닭이다. */
export const TRANSIENT_BUILD_REASONS: readonly string[] = ["index_unreachable", "port_exhausted"]
