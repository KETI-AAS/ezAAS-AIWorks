// 활동 저장소의 순수 부분: 엔진 읽기 합치기 · 끝 알림을 낼지 · 간격 · 칩 글 · sessionStorage 쓰기/읽기.
// 화면 · 타이머는 components/jobs 쪽이 맡고, 여기에는 부수 효과가 없다(저장소 접근만 주입 가능하고 try/catch 로 감싼다).
import { formatElapsed, type BackgroundJob, type JobStatus, type JobType } from "@/lib/background-jobs"
import type { JobListItem } from "@/lib/deploy-engine/client"
import { engineJobKey, statusOfEngine } from "@/lib/jobs/engine-jobs"

// ── 엔진 읽기: 진행 중 전부 + 최근 끝난 것 ─────────────────────────────────────────────

// 「진행 중 전부」 읽기의 상태 값과 길이. 새 잡이 많이 생겨도 오래 도는 일이 목록에서 밀려나지 않게 따로 읽는다.
export const ACTIVE_ENGINE_STATUSES = ["queued", "starting", "running"]
export const ACTIVE_JOBS_LIMIT = 100

// 읽는 간격: 진행 중인 일이 있으면 짧게, 없으면 길게. 시험은 짧은 값을 넘겨 쓴다.
export type PollIntervals = { active: number; idle: number }
export const DEFAULT_POLL: PollIntervals = { active: 2000, idle: 10000 }

export function pollDelay(hasActive: boolean, intervals: PollIntervals = DEFAULT_POLL): number {
  return hasActive ? intervals.active : intervals.idle
}

const createdAt = (item: JobListItem) => {
  const t = Date.parse(item.created_at ?? "")
  return Number.isFinite(t) ? t : -Infinity
}

// 두 읽기를 한 목록으로: 열쇠(종류 + 번호)가 같으면 하나. 끝난 쪽이 이긴다(끝남은 되돌아가지 않으므로 더 늦은 소식).
// 결과는 만든 때가 새로운 순.
export function mergeEngineItems(...lists: JobListItem[][]): JobListItem[] {
  const byKey = new Map<string, JobListItem>()
  for (const item of lists.flat()) {
    const key = engineJobKey(item)
    const seen = byKey.get(key)
    if (!seen || (statusOfEngine(seen.status) === "running" && statusOfEngine(item.status) !== "running")) byKey.set(key, item)
  }
  return [...byKey.values()].sort((a, b) => createdAt(b) - createdAt(a))
}

// 엔진 몫 일이 「진행 중」 인데 두 읽기(진행 중 전부 · 최근 끝난 20)가 모두 성공했고 어느 쪽에도 없으면, 엔진은 그 일을 더 알리지 않는 것이다
// (끝난 지 오래돼 최근 20 밖으로 밀림 · 새로고침 복원 뒤 특히). 끝 상태를 모르므로 성공 · 실패로 칠하지 않고 목록에서 벗긴다 —
// 칩 · 떠나기 경고가 영원히 남지 않게. 끝 알림 · 읽지 않음 수는 올리지 않는다(결과를 모른다). 결과는 관리의 작업 목록에서 본다.
// 읽기 하나라도 실패했으면(null) 아무것도 바꾸지 않는다. 엔진 몫이 아닌 줄(큰 추론 추적기가 따라가는 줄)은 건드리지 않는다.
export function vanishedEngineJobs(
  jobs: readonly BackgroundJob[],
  engineOwned: ReadonlySet<string>,
  active: readonly JobListItem[] | null,
  recent: readonly JobListItem[] | null,
): string[] {
  if (active === null || recent === null) return []
  const seen = new Set([...active, ...recent].map(engineJobKey))
  return jobs.filter((j) => j.status === "running" && engineOwned.has(j.id) && !seen.has(j.id)).map((j) => j.id)
}

// ── 끝 알림을 낼지 ─────────────────────────────────────────────────────────────────

// 진행 중으로 알던 일이 끝났을 때만 알린다. 처음 보는 줄이 이미 끝남이면(오래전에 끝난 일) 알리지 않는다.
// 새로고침 뒤에는 저장해 둔 「진행 중」 이 이전 상태가 되므로 새로고침 사이에 끝난 일도 한 번 알린다.
// 하나 더: 「확인 필요」 로 알던 판을 관리자가 정했을 때(승인 → 끝남 · 거절 → 실패) 한 번 알린다 — 그 알림이 등록한 사람이 기다리는 소식이다.
export function shouldNotifySettle(previous: JobStatus | undefined, next: JobStatus): boolean {
  if (previous === "needs_review") return next === "completed" || next === "failed"
  return previous === "running" && next !== "running"
}

// 이미 정해진 확인 필요 줄(승인 → 끝남 · 거절 → 실패, 줄 글을 가짐)에 「확인 필요」 읽기가 늦게 와도 되돌리지 않는다 — 결정은 되돌릴 수 없다.
// (같은 탭 관리 큐가 줄을 먼저 올린 뒤, 결정 전에 시작한 엔진 읽기가 늦게 끝나면 이런 읽기가 온다. 되돌리면 다음 읽기에서 토스트가 한 번 더 뜬다.)
export function keepsDecision(existing: Pick<BackgroundJob, "status" | "note">, incoming: Pick<BackgroundJob, "status">): boolean {
  return incoming.status === "needs_review" && existing.status !== "needs_review" && existing.note !== undefined
}

// ── 칩 ─────────────────────────────────────────────────────────────────────────────

export const runningOf = (jobs: readonly BackgroundJob[]): BackgroundJob[] => jobs.filter((j) => j.status === "running")

export function startedAtOf(job: Pick<BackgroundJob, "startedAt" | "updatedAt">): number {
  return job.startedAt ?? job.updatedAt
}

const DOING: Record<JobType, string> = {
  training: "학습 중",
  preprocessing: "자동 전처리 중",
  inference: "큰 추론 중",
  prep: "추론 준비 검사 중",
  serving: "추론 준비 중",
  register: "등록 중",
  "train-register": "학습 결과 등록 중",
  upload: "올리는 중",
}

// 칩 글. 진행 중이 없으면 null(칩을 숨긴다). 하나뿐이면 그 일의 이름과 경과, 여럿이면 개수.
export function chipSummary(jobs: readonly BackgroundJob[], now: number): { count: number; text: string } | null {
  const running = runningOf(jobs)
  if (running.length === 0) return null
  if (running.length === 1) {
    const only = running[0]
    return { count: 1, text: `${DOING[only.type]} · ${formatElapsed(now - startedAtOf(only))}` }
  }
  return { count: running.length, text: `진행 중 ${running.length}` }
}

// ── sessionStorage ─────────────────────────────────────────────────────────────────

export const ACTIVITY_KEY = "activity-store-v1"
const MAX_SAVED = 30

export type SavedActivity = { jobs: BackgroundJob[]; unread: number }
type StorageLike = Pick<Storage, "getItem" | "setItem">

const TYPES: readonly string[] = ["training", "preprocessing", "inference", "prep", "serving", "register", "train-register", "upload"]
const STATUSES: readonly string[] = ["running", "completed", "failed", "canceled", "interrupted", "needs_review"]

function cleanJob(raw: unknown): BackgroundJob | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== "string" || typeof r.title !== "string") return null
  if (typeof r.type !== "string" || !TYPES.includes(r.type)) return null
  if (typeof r.status !== "string" || !STATUSES.includes(r.status)) return null
  if (typeof r.updatedAt !== "number" || !Number.isFinite(r.updatedAt)) return null
  const job: BackgroundJob = { id: r.id, type: r.type as JobType, status: r.status as JobStatus, title: r.title, updatedAt: r.updatedAt }
  const n = r.note as Record<string, unknown> | null | undefined
  if (n && typeof n === "object" && typeof n.text === "string" && (n.tone === "warn" || n.tone === "ok" || n.tone === "err")) {
    job.note = { text: n.text, tone: n.tone }
  }
  if (typeof r.href === "string" && r.href.startsWith("/")) job.href = r.href
  if (r.unregistered === true) job.unregistered = true
  if (typeof r.startedAt === "number" && Number.isFinite(r.startedAt)) job.startedAt = r.startedAt
  if (r.breaksOnLeave === true) job.breaksOnLeave = true
  if (r.stopsOnNavigate === true) job.stopsOnNavigate = true
  return job
}

// 저장된 글 → 활동. 없음 · 깨짐 · 모르는 꼴이면 null 이고, 줄 하나가 깨졌으면 그 줄만 버린다.
export function parseSaved(text: string | null): SavedActivity | null {
  if (!text) return null
  try {
    const v = JSON.parse(text) as unknown
    if (!v || typeof v !== "object") return null
    const o = v as Record<string, unknown>
    if (!Array.isArray(o.jobs)) return null
    const jobs = o.jobs.map(cleanJob).filter((j): j is BackgroundJob => j !== null)
    const unread = typeof o.unread === "number" && Number.isFinite(o.unread) && o.unread > 0 ? Math.floor(o.unread) : 0
    return { jobs, unread }
  } catch {
    return null
  }
}

const sessionStore = (): StorageLike | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage
  } catch {
    return null
  }
}

// 읽기 · 쓰기는 어디서 막혀도(비공개 창 · 저장소 끔 · 용량) 조용히 빈 값 · 무시. 저장 못 하면 새로고침 뒤 복원만 안 될 뿐이다.
export function readSaved(storage: StorageLike | null = sessionStore()): SavedActivity | null {
  if (!storage) return null
  try {
    return parseSaved(storage.getItem(ACTIVITY_KEY))
  } catch {
    return null
  }
}

export function writeSaved(state: SavedActivity, storage: StorageLike | null = sessionStore()): void {
  if (!storage) return
  try {
    storage.setItem(ACTIVITY_KEY, JSON.stringify({ jobs: state.jobs.slice(0, MAX_SAVED), unread: state.unread }))
  } catch {
    // 저장하지 못하면 복원이 안 될 뿐이다.
  }
}
