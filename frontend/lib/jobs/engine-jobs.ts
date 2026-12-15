// 엔진 잡 목록(GET /jobs 의 중계 /api/admin/jobs) 한 줄 → 알림 종 한 항목. 순수 모듈.
// 엔진 잡 종류: prep(올리기 검사) · train(학습) · inference(추론). 번호는 종류마다 1부터라 항목 열쇠에 종류를 넣는다.
import type { JobListItem } from "@/lib/deploy-engine/client"
import type { JobNote, JobStatus, JobType } from "@/lib/background-jobs"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"
import { readinessView } from "@/lib/register/readiness-view"
import { reviewNotice, type ReviewNotice, type ReviewPhase } from "@/lib/review/review-text"
import type { ModelVersionStatus } from "@/lib/deploy-engine/client"
import { deployHref } from "@/lib/registry/model-links"
import { registrationOf, UNKNOWN_REGISTERED, type RegisteredVersions } from "@/lib/registry/registered-versions"

export type EngineJobInput = {
  id: string
  type: JobType
  status: JobStatus
  title: string
  /** 확인 필요 판의 한 줄 글(결정 전 · 승인 · 거절). 없으면 상태 글. */
  note?: JobNote
  href?: string
  /** true 면 등록 행이 없는 판(엔진에만 있는 판)의 작업이라 갈 화면이 없다 — 줄이 링크 대신 「등록되지 않은 모델의 작업」 을 보인다. */
  unregistered?: true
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

// ── 확인 필요 판의 결정 ─────────────────────────────────────────────────────────────
// 엔진 잡은 관리자가 승인 · 거절한 뒤에도 failed · prep.needs_review 로 남는다(계약). 그래서 종은 그 판의 모델 판 GET 에서 review 를 읽어 본다.
// 읽은 것(snapshot)이 이 잡의 판이 아니면(그 뒤 다시 올려 마지막 올리기 잡이 바뀜) 쓰지 않는다 — 모르면 「확인 필요」 그대로다.
export type ReviewSnapshot = Pick<ModelVersionStatus, "prepare" | "readiness" | "review">

/** 이 줄이 확인 필요 판이면 그 판 번호(모델 판을 읽을 열쇠). 아니면 null. */
export function reviewVersionOf(item: Pick<JobListItem, "kind" | "status" | "error" | "ai_model_version_id">): number | null {
  const v = item.ai_model_version_id
  return item.kind === "prep" && isNeedsReviewJob(item) && typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null
}

const snapshotOf = (item: Pick<JobListItem, "job_id">, snapshot: ReviewSnapshot | null | undefined): ReviewSnapshot | null =>
  snapshot && snapshot.prepare?.job_id === item.job_id ? snapshot : null

/** 더 읽지 않아도 되는 읽기인가: 관리자가 정했거나, 이 잡이 그 판의 마지막 올리기 잡이 아니다(결정이 올 일이 없다). */
export const reviewSnapshotFinal = (item: Pick<JobListItem, "job_id">, snapshot: ReviewSnapshot | null | undefined): boolean =>
  !!snapshot && (!!snapshot.review || snapshot.prepare?.job_id !== item.job_id)

// 결정 전 → 확인 필요(주의), 승인 → 끝남(승인했으나 아직 추론 못 하면 주의 색), 거절 → 실패(빨강).
const STATUS_OF_PHASE: Record<ReviewPhase, JobStatus> = { pending: "needs_review", approved: "completed", approved_not_ready: "completed", rejected: "failed" }

/** 확인 필요 줄의 글 · 종 상태. 판을 못 읽었으면(snapshot 없음) 결정 전 글이다. */
export function reviewOfItem(item: Pick<JobListItem, "job_id" | "error">, snapshot?: ReviewSnapshot | null): ReviewNotice & { status: JobStatus } {
  const snap = snapshotOf(item, snapshot)
  const notice = reviewNotice({ message: item.error?.message, review: snap?.review ?? null, readinessState: snap ? readinessView(snap).state : null })
  return { ...notice, status: STATUS_OF_PHASE[notice.phase] }
}

// 종에 올릴 항목 열쇠. 추론은 큰 추론 추적이 쓰는 열쇠(inference-<번호>)와 같아 한 줄로 합쳐진다.
export function engineJobKey(item: Pick<JobListItem, "kind" | "job_id">): string {
  return `${item.kind}-${item.job_id}`
}

// 잡마다 진짜 화면으로 가는 링크. 가리킬 곳을 모르면 null(링크를 지어내지 않는다).
//  - 추론: 그 판의 추론 화면에서 그 잡을 다시 붙는다(/models/reg-<판>/deploy?job=<번호>).
//  - 학습: 학습 잡 화면(/training/runs/<번호>).
//  - 올리기 검사: 그 버전의 등록 결과 화면(/register/result/<번호> — 실패 · 확인 필요로 끝난 버전도 막히지 않는다). 번호가 없으면 모델 목록.
// 추론 화면 · 등록 결과 화면은 등록 행이 있는 판만 연다(없으면 404). 등록 목록(reg)을 읽어 그 판에 행이 없다고 확인되면 링크하지 않는다(null) —
// 읽지 못했거나 목록이 잘렸으면 모르는 것이라 지금처럼 링크하고, 화면이 안내한다. reg 를 안 주면 모르는 것으로 본다.
export function hrefOfEngineJob(
  item: Pick<JobListItem, "kind" | "job_id" | "ai_model_version_id">,
  reg: RegisteredVersions = UNKNOWN_REGISTERED,
): string | null {
  const version = item.ai_model_version_id
  const hasVersion = typeof version === "number" && Number.isInteger(version) && version > 0
  switch (item.kind) {
    case "inference":
      return hasVersion && registrationOf(reg, version) !== "no" ? `${deployHref(version)}?job=${item.job_id}` : null
    case "train":
      return `/training/runs/${item.job_id}`
    case "prep":
      if (!hasVersion) return "/models"
      return registrationOf(reg, version) !== "no" ? `/register/result/${version}` : null
    default:
      return null
  }
}

/** 이 줄이 등록 행 없는 판의 작업인가(추론 화면 · 등록 결과 화면으로 갈 줄만 센다). 링크 규칙과 같은 판정이다. */
export function isUnregisteredJob(item: Pick<JobListItem, "kind" | "ai_model_version_id">, reg: RegisteredVersions): boolean {
  return (item.kind === "inference" || item.kind === "prep") && registrationOf(reg, item.ai_model_version_id) === "no"
}

/** 등록 행이 없는 판의 작업 줄에 보일 글. 종 · 관리 작업 큐가 같은 글을 쓴다. */
export const UNREGISTERED_JOB_TEXT = "등록되지 않은 모델의 작업"

const WORD: Record<string, string> = { prep: "추론 준비 검사", train: "학습", inference: "추론" }

// 한 줄 제목: 「종류 · 버전 N · 작업 M」 + 진행 중이면 대기 순번 · 처리한 줄. 엔진이 준 값만 쓴다.
export function titleOfEngineJob(item: Pick<JobListItem, "kind" | "job_id" | "ai_model_version_id" | "status" | "queue_position" | "total" | "processed">): string {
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
export function toEngineJobInput(
  item: JobListItem,
  known: boolean,
  now: number,
  snapshot?: ReviewSnapshot | null,
  reg: RegisteredVersions = UNKNOWN_REGISTERED,
): EngineJobInput | null {
  const type = TYPE_OF[item.kind]
  const base = statusOfItem(item)
  if (!type || base === null || !shouldShow(item, known, now)) return null
  const href = hrefOfEngineJob(item, reg)
  const unregistered = isUnregisteredJob(item, reg)
  const at = engineTimeOf(item)
  // 확인 필요 판은 관리자 결정이 상태 · 글을 정한다(잡 상태는 결정 뒤에도 그대로라 잡만 봐서는 모른다).
  const review = base === "needs_review" ? reviewOfItem(item, snapshot) : null
  const status = review?.status ?? base
  return {
    id: engineJobKey(item),
    type,
    status,
    title: titleOfEngineJob(item),
    ...(review ? { note: { text: review.text, tone: review.tone } } : {}),
    ...(href ? { href } : {}),
    ...(unregistered ? { unregistered: true as const } : {}),
    ...(at !== undefined ? { at } : {}),
  }
}
