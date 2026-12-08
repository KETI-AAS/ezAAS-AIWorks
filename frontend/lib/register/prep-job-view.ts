// 추론 준비 검사 잡 → 화면 낱말 · 색. React 없음.
// 엔진은 검사가 의심으로 남으면(예: 묶음 안 실행 파일 이름) 거절하지 않고 사람이 보게 한다 — 잡은 failed 로 끝나되 코드가 prep.needs_review 다(0158).
// 그 코드만 「확인 필요」 · 노랑(주의 토큰)으로 갈라 보이고, 그 밖의 failed 는 「실패」 · 빨강 그대로다.
import { reviewNotice, suspectLabel, type ReviewNoticeInput, type ReviewPhase } from "@/lib/review/review-text"
import { prepFailureWord } from "@/lib/register/code-words"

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
  // 관리자가 아직 정하지 않은 확인 필요일 때만 true. 정한 뒤(승인 · 거절)는 false 이고 phase 가 말한다.
  needsReview: boolean
  // 확인 필요 잡이면 지금 어디까지 왔나(결정 전 · 승인 · 승인했으나 아직 추론 못 함 · 거절). 아니면 null.
  phase: ReviewPhase | null
  // 상태 줄 뒤에 붙는 까닭 글. 없으면 null.
  detail: string | null
}

/** 의심 항목 이름(옛 이름). 읽는 규칙은 lib/review/review-text.ts 한 곳이다. */
export const reviewReason = suspectLabel

const PHASE_WORD: Record<ReviewPhase, { word: string; tone: PrepTone }> = {
  pending: { word: "확인 필요", tone: "warn" },
  approved: { word: "승인됨", tone: "ok" },
  approved_not_ready: { word: "승인됨", tone: "warn" },
  rejected: { word: "거절됨", tone: "err" },
}

/**
 * 올리기 잡 한 줄 → 화면 낱말 · 색 · 글. 확인 필요(failed · prep.needs_review)는 잡 상태가 결정 뒤에도 그대로라서
 * 모델 판 GET 의 review · 판정(extra)을 알면 그것을 먼저 본다 — 모르면 결정 전 「확인 필요」 그대로다.
 */
export function prepJobView(job: PrepJobLike | null | undefined, extra?: Pick<ReviewNoticeInput, "review" | "readinessState">): PrepJobView {
  if (!job) return { word: "기다리는 중", tone: "wait", needsReview: false, phase: null, detail: null }
  if (isNeedsReviewJob(job)) {
    const notice = reviewNotice({ message: job.error?.message, review: extra?.review, readinessState: extra?.readinessState })
    return { ...PHASE_WORD[notice.phase], needsReview: notice.phase === "pending", phase: notice.phase, detail: notice.text }
  }
  const word = JOB_WORD[job.status] ?? job.status
  const detail = job.status === "failed" && job.error?.code ? prepFailureWord(job.error.code) ?? job.error.message ?? null : null
  return { word, tone: JOB_TONE[job.status] ?? "wait", needsReview: false, phase: null, detail }
}
