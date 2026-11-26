// 엔진 잡 목록(GET /jobs 의 중계 /api/admin/jobs) 한 줄 → 알림 종 한 항목. 순수 모듈.
// 엔진 잡 종류: prep(올리기 검사) · train(학습) · inference(추론). 번호는 종류마다 1부터라 항목 열쇠에 종류를 넣는다.
import type { JobListItem } from "@/lib/de/client"
import type { JobStatus, JobType } from "@/lib/background-jobs"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"

export type EngineJobInput = {
  id: string
  type: JobType
  status: JobStatus
  title: string
  href?: string
  /** 엔진이 준 이 잡의 시각(epoch ms). 읽을 수 없으면 없음 — 그때는 화면이 받은 때를 쓴다. */
  at?: number
}

// 종이 따라가는 최근 목록의 길이. 엔진의 오래된 잡 전부를 종에 쏟지 않는다.
export const ENGINE_JOBS_LIMIT = 20
// 이미 끝난 잡은 이 시간 안에 끝난 것만 처음부터 보인다. 지켜보다 끝난 잡은 시간과 상관없이 남는다.
export const RECENT_MS = 60 * 60 * 1000

const TYPE_OF: Record<string, JobType | undefined> = { prep: "prep", train: "training", inference: "inference" }

// 엔진 상태 → 종 상태. 모르는 값은 null(그리지 않는다 — 진행 중으로 지어내지 않는다).
export function statusOfEngine(status: string): JobStatus | null {
  switch (status) {
    case "queued":
    case "starting":
    case "running":
      return "running"
    case "succeeded":
      return "completed"
    case "failed":
      return "failed"
    case "canceled":
      return "canceled"
    default:
      return null
  }
}

// 한 줄의 종 상태. 엔진 상태 그대로이되, 올리기 검사가 사람이 볼 차례(failed · prep.needs_review)로 끝났으면 「확인 필요」 다.
// 종 · 끝 알림 · 관리 작업 큐가 같은 말을 쓰도록 이 함수 하나만 거친다.
export function statusOfItem(item: Pick<JobListItem, "kind" | "status" | "error">): JobStatus | null {
  if (item.kind === "prep" && isNeedsReviewJob(item)) return "needs_review"
  return statusOfEngine(item.status)
}

// 종에 올릴 항목 열쇠. 추론은 큰 추론 추적이 쓰는 열쇠(inference-<번호>)와 같아 한 줄로 합쳐진다.
export function engineJobKey(item: Pick<JobListItem, "kind" | "job_id">): string {
  return `${item.kind}-${item.job_id}`
}

// 잡마다 진짜 화면으로 가는 링크. 가리킬 곳을 모르면 null(링크를 지어내지 않는다).
//  - 추론: 그 판의 추론 화면에서 그 잡을 다시 붙는다(/models/reg-<판>/deploy?job=<번호>).
//  - 학습: 학습 잡 화면(/training/runs/<번호>).
//  - 올리기 검사: 그 버전의 등록 결과 화면(/register/result/<번호> — 실패 · 확인 필요로 끝난 버전도 막히지 않는다). 번호가 없으면 모델 목록.
export function hrefOfEngineJob(item: Pick<JobListItem, "kind" | "job_id" | "ai_model_version_id">): string | null {
  const version = item.ai_model_version_id
  const hasVersion = typeof version === "number" && Number.isInteger(version) && version > 0
  switch (item.kind) {
    case "inference":
      return hasVersion ? `/models/reg-${version}/deploy?job=${item.job_id}` : null
    case "train":
      return `/training/runs/${item.job_id}`
    case "prep":
      return hasVersion ? `/register/result/${version}` : "/models"
    default:
      return null
  }
}

const WORD: Record<string, string> = { prep: "올리기 검사", train: "학습", inference: "추론" }

// 한 줄 제목: 「종류 · 버전 N · 작업 M」 + 진행 중이면 대기 순번 · 처리한 줄. 엔진이 준 값만 쓴다.
export function titleOfEngineJob(item: JobListItem): string {
  const parts = [WORD[item.kind] ?? item.kind]
  if (typeof item.ai_model_version_id === "number") parts.push(`버전 ${item.ai_model_version_id}`)
  parts.push(`작업 ${item.job_id}`)
  if (item.status === "queued" && typeof item.queue_position === "number" && item.queue_position > 0) {
    parts.push(`대기 약 ${Math.round(item.queue_position)}번째`)
  } else if (item.status === "running" && typeof item.total === "number" && item.total > 0) {
    parts.push(`${item.processed ?? 0} / ${item.total}`)
  }
  return parts.join(" · ")
}

const isTerminal = (s: JobStatus) => s !== "running"

// 이 줄을 종에 올릴지. 진행 중이면 항상, 끝난 잡은 최근 것만(이미 알고 있는 잡이면 시간과 상관없이).
export function shouldShow(item: JobListItem, known: boolean, now: number): boolean {
  const status = statusOfItem(item)
  if (status === null) return false
  if (!isTerminal(status) || known) return true
  const at = Date.parse(item.finished_at ?? item.created_at ?? "")
  return Number.isFinite(at) && now - at <= RECENT_MS
}

// 종 줄에 보일 시각: 끝난 잡은 끝난 때(없으면 시작, 없으면 만든 때), 진행 중이면 시작한 때(없으면 만든 때).
// 읽을 수 없는 값(빈 값 · 날짜가 아닌 글)은 건너뛰고 다음 후보를 본다. 모두 없으면 undefined.
export function engineTimeOf(item: Pick<JobListItem, "status" | "created_at" | "started_at" | "finished_at">): number | undefined {
  const terminal = statusOfEngine(item.status) !== "running"
  const candidates = terminal ? [item.finished_at, item.started_at, item.created_at] : [item.started_at, item.created_at]
  for (const c of candidates) {
    if (typeof c !== "string" || c === "") continue
    const t = Date.parse(c)
    if (Number.isFinite(t)) return t
  }
  return undefined
}

// 엔진 잡 한 줄 → 종 항목. 올리지 않을 줄(모르는 종류 · 모르는 상태 · 오래된 끝난 잡)은 null.
export function toEngineJobInput(item: JobListItem, known: boolean, now: number): EngineJobInput | null {
  const type = TYPE_OF[item.kind]
  const status = statusOfItem(item)
  if (!type || status === null || !shouldShow(item, known, now)) return null
  const href = hrefOfEngineJob(item)
  const at = engineTimeOf(item)
  return {
    id: engineJobKey(item),
    type,
    status,
    title: titleOfEngineJob(item),
    ...(href ? { href } : {}),
    ...(at !== undefined ? { at } : {}),
  }
}
