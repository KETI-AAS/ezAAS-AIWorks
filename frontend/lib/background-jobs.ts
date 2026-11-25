export type JobType = "training" | "preprocessing" | "inference" | "prep"

export type JobStatus = "running" | "completed" | "failed" | "canceled"

export interface BackgroundJob {
  id: string
  type: JobType
  status: JobStatus
  /** Short human title, e.g. the target model or dataset name. */
  title: string
  /** Epoch millis when the job entered its current status. */
  updatedAt: number
  /** Where the list item leads, when it leads anywhere. */
  href?: string
}

const JOB_TYPE_LABEL: Record<JobType, string> = {
  training: "AI Training",
  preprocessing: "자동 전처리",
  inference: "큰 추론",
  prep: "올리기 검사",
}

export function jobTypeLabel(type: JobType): string {
  return JOB_TYPE_LABEL[type]
}

/** One-line description of a job's current state, used in toasts and the list. */
export function describeJob(job: Pick<BackgroundJob, "type" | "status">): string {
  const label = JOB_TYPE_LABEL[job.type]
  switch (job.status) {
    case "running":
      return `${label} 진행 중`
    case "completed":
      return `${label} 완료`
    case "failed":
      return `${label} 실패`
    case "canceled":
      return `${label} 취소됨`
  }
}

/** 줄에 찍을 시각: 올린 쪽이 시각(at)을 줬으면 그것, 아니면(없음 · 날짜 아님) 받은 때. */
export function stampOf(at: number | undefined, received: number): number {
  return typeof at === "number" && Number.isFinite(at) ? at : received
}

/** Compact Korean relative-time formatter. */
export function formatRelativeTime(from: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - from)
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return "방금 전"
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}분 전`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}시간 전`
  const day = Math.floor(hr / 24)
  return `${day}일 전`
}
