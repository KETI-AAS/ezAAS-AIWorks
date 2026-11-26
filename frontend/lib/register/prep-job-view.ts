// 추론 준비 검사 잡 → 화면 낱말 · 색. React 없음.
// 엔진은 검사가 의심으로 남으면(예: 묶음 안 실행 파일 이름) 거절하지 않고 사람이 보게 한다 — 잡은 failed 로 끝나되 코드가 prep.needs_review 다(0158).
// 그 코드만 「확인 필요」 · 노랑(주의 토큰)으로 갈라 보이고, 그 밖의 failed 는 「실패」 · 빨강 그대로다.
export type PrepTone = "wait" | "run" | "ok" | "err" | "warn"

export const NEEDS_REVIEW_CODE = "prep.needs_review"

const JOB_WORD: Record<string, string> = { queued: "기다리는 중", running: "추론 준비 검사 중", succeeded: "완료", failed: "실패" }
const JOB_TONE: Record<string, PrepTone> = { queued: "wait", running: "run", succeeded: "ok", failed: "err" }

/** 엔진 잡 한 줄이 「사람이 볼 차례」 인가: 상태 failed 이고 오류 코드가 prep.needs_review. 화면마다 같은 말을 쓰도록 이 한 곳에서 가른다. */
export const isNeedsReviewJob = (job: { status: string; error?: { code?: string } | null } | null | undefined): boolean =>
  !!job && job.status === "failed" && job.error?.code === NEEDS_REVIEW_CODE

export type PrepJobLike = { status: string; error?: { code?: string; message?: string } | null }

export type PrepJobView = {
  word: string
  tone: PrepTone
  needsReview: boolean
  // 상태 줄 뒤에 붙는 까닭 글. 없으면 null.
  detail: string | null
}

const EXECUTABLE_NAME = /([\w.\-/]+\.(?:sh|bash|bat|cmd|ps1|exe|com|msi|run))\b/i

/** 까닭을 쉬운 말로. 엔진이 준 글에 실행 파일 이름이 있으면 그 이름을 보인다. */
export function reviewReason(message: string | undefined): string {
  const name = message ? EXECUTABLE_NAME.exec(message)?.[1] : null
  return name ? `묶음 안 실행 파일(${name})` : "검사에서 의심으로 남은 항목"
}

export function prepJobView(job: PrepJobLike | null | undefined): PrepJobView {
  if (!job) return { word: "기다리는 중", tone: "wait", needsReview: false, detail: null }
  if (isNeedsReviewJob(job)) {
    const error = job.error as { message?: string }
    return {
      word: "확인 필요",
      tone: "warn",
      needsReview: true,
      detail: `확인 필요 — ${reviewReason(error.message)}이 있어 관리자가 확인합니다 (${NEEDS_REVIEW_CODE})`,
    }
  }
  const word = JOB_WORD[job.status] ?? job.status
  const detail = job.status === "failed" && job.error?.code ? `${job.error.code}${job.error.message ? `: ${job.error.message}` : ""}` : null
  return { word, tone: JOB_TONE[job.status] ?? "wait", needsReview: false, detail }
}
