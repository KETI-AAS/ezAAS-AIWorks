// 관리 작업 큐 한 줄의 상태 말. React 없음.
// 엔진 상태 낱말은 그대로 두되, 올리기 검사가 의심으로 남아 사람이 볼 차례(failed · prep.needs_review)는
// 「실패」 가 아니라 「확인 필요」 다 — 등록 결과 · 알림 종 · 끝 알림과 같은 말이다.
import type { JobListItem } from "@/lib/de/client"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"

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

export const rowStatusLabel = (j: Pick<JobListItem, "kind" | "status" | "error">): string => (isReviewRow(j) ? "확인 필요" : statusLabel(j.status))
