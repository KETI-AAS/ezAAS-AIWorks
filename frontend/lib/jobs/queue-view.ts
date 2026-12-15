// 관리 작업 큐 한 줄의 상태 말. React 없음.
// 엔진 상태 낱말은 그대로 두되, 올리기 검사가 의심으로 남아 사람이 볼 차례(failed · prep.needs_review)는
// 「실패」 가 아니라 「확인 필요」 다 — 등록 결과 · 알림 종 · 끝 알림과 같은 말이다.
import type { JobListItem, ReviewInfo } from "@/lib/deploy-engine/client"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"
import { decisionWord } from "@/lib/review/review-text"

export const STATUS_LABEL: Record<string, string> = {
  queued: "대기",
  starting: "추론 준비 중",
  running: "실행 중",
  succeeded: "완료",
  failed: "실패",
  canceled: "취소됨",
}

export const statusLabel = (s: string) => STATUS_LABEL[s] ?? s

export const isReviewRow = (j: Pick<JobListItem, "kind" | "status" | "error">): boolean => j.kind === "prep" && isNeedsReviewJob(j)

// 확인 필요 줄은 관리자가 정했으면(review) 「승인됨」 · 「거절됨」 — 잡 상태는 결정 뒤에도 failed 로 남기 때문이다. 모르면 「확인 필요」.
export const rowStatusLabel = (j: Pick<JobListItem, "kind" | "status" | "error">, review?: ReviewInfo | null): string =>
  isReviewRow(j) ? (decisionWord(review) ?? "확인 필요") : statusLabel(j.status)

// 상태 거르기 「실패」 에 이 줄이 들어가는가. 확인 필요 판의 엔진 잡 상태는 결정 전 · 승인 뒤에도 failed 로 남지만, 결정 전은 「확인 필요」(노랑 · 관리자 차례) ·
// 승인된 판은 「승인됨」 이라 실패가 아니다 — 줄 · 숫자에서 뺀다(관제 11-28 04:5x). 거절됨은 그 판을 쓸 수 없어 실패와 같은 빨강이고,
// 거르기 목록에 거절됨 자리가 따로 없어 「실패」 에 남긴다(줄에는 「거절됨」 이라고 적힌다).
export const showsUnderStatusFilter = (
  filter: string,
  j: Pick<JobListItem, "kind" | "status" | "error">,
  review?: ReviewInfo | null,
): boolean => !(filter === "failed" && isReviewRow(j) && review?.decision !== "rejected")

// 작업 표의 칸에 찍는 시각(월-일 시:분:초). 칸이 좁아야 오류 · 취소 칸이 한 화면에 들어오므로 연도는 뺀다. 읽을 수 없으면 글 그대로, 없으면 「-」.
export function formatQueueTime(t: string | null | undefined): string {
  if (!t) return "-"
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return t
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
