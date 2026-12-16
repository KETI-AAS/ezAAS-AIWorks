// 뒤의 넷(serving · register · train-register · upload)은 엔진 잡이 아닌 기다림이 들어올 자리다(활동 저장소의 다음 조각).
export type JobType =
  | "training"
  | "preprocessing"
  | "inference"
  | "prep"
  | "serving"
  | "register"
  | "train-register"
  | "upload"

// interrupted: 브라우저가 요청을 끊어 결과를 모르게 된 일(새로고침 · 탭 닫기).
// needs_review: 올리기 검사가 의심으로 남아 사람이 보는 차례(엔진 잡은 failed · prep.needs_review). 끝난 일로 센다 — 실패가 아니라 「확인 필요」 · 주의 색.
export type JobStatus = "running" | "completed" | "failed" | "canceled" | "interrupted" | "needs_review"

/** 줄에 찍을 한 줄 글(describeJob 대신). 확인 필요 판은 관리자 결정까지 담아 이 글로 보인다. tone: 주의(warn) · 좋음(ok) · 나쁨(err). */
export interface JobNote {
  text: string
  tone: "warn" | "ok" | "err"
}

export interface BackgroundJob {
  id: string
  type: JobType
  status: JobStatus
  /** Short human title, e.g. the target model or dataset name. */
  title: string
  /** Epoch millis when the job entered its current status. */
  updatedAt: number
  /** 있으면 종 · 토스트가 describeJob 대신 이 글을 보인다(확인 필요 판의 결정 글). */
  note?: JobNote
  /** Where the list item leads, when it leads anywhere. */
  href?: string
  /** true 면 등록 행이 없는 판(엔진에만 있는 판)의 작업이라 링크가 없다 — 줄이 「등록되지 않은 모델의 작업」 을 보인다. */
  unregistered?: true
  /** Epoch millis when the job began running — 경과를 화면이 아니라 일에서 센다. */
  startedAt?: number
  /** true 면 새로고침 · 탭 닫기가 이 일을 끊는다(올리는 중). 떠나기 경고가 더 센 글을 쓴다. */
  breaksOnLeave?: boolean
  /** true 면 앱 안 이동이 이 일의 다음 걸음을 멈춘다(입력 파일 올리기 — 올리기까지만 끝나고 추론은 다시 실행해야 한다). 앱 안 이동 확인 대화 글이 이것으로 갈린다. */
  stopsOnNavigate?: boolean
}

const JOB_TYPE_LABEL: Record<JobType, string> = {
  training: "AI Training",
  preprocessing: "자동 전처리",
  inference: "큰 추론",
  prep: "추론 준비 검사",
  serving: "추론 준비",
  register: "모델 등록",
  "train-register": "학습 결과 등록",
  upload: "파일 올리기",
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
    case "interrupted":
      return `${label} 끊김`
    case "needs_review":
      return `${label} 확인 필요`
  }
}

/** 종 · 토스트에 보일 한 줄: 줄이 자기 글(note)을 가졌으면 그것, 아니면 상태 글. */
export function jobMessage(job: Pick<BackgroundJob, "type" | "status" | "note">): string {
  return job.note?.text ?? describeJob(job)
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

/** 경과 시간 글: 56초 · 3분 12초 · 1시간 2분. */
export function formatElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  if (sec < 60) return `${sec}초`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}분 ${sec % 60}초`
  return `${Math.floor(min / 60)}시간 ${min % 60}분`
}
