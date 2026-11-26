// 엔진 잡이 아닌 긴 요청(모델 등록 · 학습 결과 등록 · 파일 올리기)을 화면이 아니라 공급자가 쥐고 지켜보는 순수 부분. React 없음 — 시계는 주입한다.
// 화면은 결과를 받아 보여 줄 뿐이라 화면을 떠나도 요청은 이어지고, 끝나면 칩 · 끝 알림(「결과 보기」)이 난다.
// 새로고침 · 탭 닫기로 끊긴 요청은 결과를 모른다 — 저장해 둔 「진행 중」 줄을 「끊김」 으로 돌린다(interruptedOf).
import type { BackgroundJob, JobStatus, JobType } from "@/lib/background-jobs"
import { deployEntryHref } from "@/lib/registry/model-links"
import type { RegResult, Registered, RegisteredTrain } from "@/lib/register/client"
import type { UploadResult } from "@/lib/inference/file-upload"

export type RequestType = Extract<JobType, "register" | "train-register" | "upload">

const REQUEST_TYPES: readonly JobType[] = ["register", "train-register", "upload"]
export const isRequestType = (type: JobType): type is RequestType => REQUEST_TYPES.includes(type)

/** 공급자의 활동 한 줄에 올릴 값. silent 면 끝 알림 · 읽지 않음 수를 올리지 않는다(화면이 이미 결과를 보이는 경우). */
export type RequestActivity = {
  id: string
  type: RequestType
  status: JobStatus
  title: string
  href?: string
  startedAt: number
  at?: number
  breaksOnLeave?: boolean
  stopsOnNavigate?: boolean
  silent?: boolean
}

export type Settled = { status: Exclude<JobStatus, "running">; title?: string; href?: string; silent?: boolean }

export type TrackSpec<T> = {
  id: string
  type: RequestType
  title: string
  /** true 면 새로고침 · 탭 닫기(올리는 중)가 이 요청을 끊는다 — 떠나기 경고가 「끊깁니다」 로 더 세게 나간다. */
  breaksOnLeave?: boolean
  /** true 면 앱 안 이동도 다음 걸음을 멈춘다 — 앱 안 이동 확인 대화가 사실대로 쓴다. */
  stopsOnNavigate?: boolean
  run: () => Promise<T>
  /** 응답으로 끝 상태 · 제목 · 결과 주소를 정한다. */
  settle: (result: T) => Settled
}

export type TrackDeps = { upsert: (activity: RequestActivity) => void; now: () => number }

const clip = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** 요청을 시작하며 「진행 중」 줄을 올리고, 끝나면 settle 이 정한 끝 상태로 바꾼다. 응답은 그대로 돌려준다. 던지면 「실패」 로 끝내고 다시 던진다. */
export async function trackRequest<T>(deps: TrackDeps, spec: TrackSpec<T>): Promise<T> {
  const startedAt = deps.now()
  deps.upsert({ id: spec.id, type: spec.type, status: "running", title: spec.title, startedAt, ...(spec.breaksOnLeave ? { breaksOnLeave: true } : {}), ...(spec.stopsOnNavigate ? { stopsOnNavigate: true } : {}) })
  let result: T
  try {
    result = await spec.run()
  } catch (error) {
    deps.upsert({ id: spec.id, type: spec.type, status: "failed", title: `${spec.title} · 요청이 끝나지 못했습니다`, startedAt, at: deps.now(), breaksOnLeave: false, stopsOnNavigate: false })
    throw error
  }
  const s = spec.settle(result)
  deps.upsert({
    id: spec.id,
    type: spec.type,
    status: s.status,
    title: s.title ?? spec.title,
    ...(s.href ? { href: s.href } : {}),
    startedAt,
    at: deps.now(),
    breaksOnLeave: false,
    stopsOnNavigate: false,
    ...(s.silent ? { silent: true } : {}),
  })
  return result
}

// ── 활동 열쇠 · 제목 · 결과 주소 ──────────────────────────────────────────────────────────

export const requestActivityId = (type: RequestType, startedAt: number, tag = "") => `${type}-${startedAt.toString(36)}${tag ? `-${tag}` : ""}`
/** 등록 결과를 다시 붙는 주소. 판 번호로 등록 서비스의 판 한 건과 엔진의 올리기 검사 잡을 읽는다. */
export const registrationResultHref = (versionId: number) => `/register/result/${versionId}`
export const trainRunHref = (jobId: number) => `/training/runs/${jobId}`
/** 엔진 잡 목록이 만드는 학습 줄과 같은 열쇠 · 제목 — 시작한 순간 올린 줄이 곧 목록의 줄과 하나로 합쳐진다. */
export const trainRunActivityId = (jobId: number) => `train-${jobId}`
export const trainRunTitle = (versionId: number | null, jobId: number) => ["학습", ...(versionId !== null ? [`버전 ${versionId}`] : []), `작업 ${jobId}`].join(" · ")
export const inferenceScreenHref = (modelId: string | number) => deployEntryHref(String(modelId))

// ── 응답 → 끝 상태 ───────────────────────────────────────────────────────────────────────

export function settleRegister(name: string, r: RegResult<Registered>): Settled {
  if (r.ok) {
    const id = r.data.ai_model_version_id
    return { status: "completed", title: `${name} · 버전 ${id}`, href: registrationResultHref(id) }
  }
  return { status: "failed", title: `${name} · ${clip(r.error.message)}` }
}

export function settleTrainRegister(name: string, r: RegResult<RegisteredTrain>): Settled {
  if (r.ok) {
    const id = r.data.ai_model_version_id
    return { status: "completed", title: `${name} · 버전 ${id}`, href: registrationResultHref(id) }
  }
  return { status: "failed", title: `${name} · ${clip(r.error.message)}` }
}

// 추론 입력 파일 올리기. 화면이 아직 있으면 올리기는 큰 흐름의 한 걸음이라 알림 없이 끝낸다(오류도 화면이 보인다).
// 올리는 사이 화면을 떠났다면 다음 걸음(추론 보내기)은 나가지 않는다 — 그 사실을 끝 글에 적고 추론 화면으로 보낸다.
export function settleUpload(fileName: string, r: UploadResult, screenAlive: boolean, href: string): Settled {
  if (screenAlive) return r.ok ? { status: "completed", silent: true } : { status: "failed", title: `${fileName} · ${clip(r.message)}`, silent: true }
  if (r.ok) return { status: "completed", title: `${fileName} · 올리기까지만 끝났습니다 — 추론은 이 화면에서 다시 실행해 주세요`, href }
  return { status: "failed", title: `${fileName} · ${clip(r.message)}`, href }
}

// ── 새로고침으로 끊긴 요청 ───────────────────────────────────────────────────────────────

/** 저장해 둔 줄 중 요청 몫의 「진행 중」 — 새로고침 · 탭 닫기가 끊었으므로 결과를 모른다. 엔진 · 서빙 몫 줄은 되살려 다시 지켜보므로 여기 들지 않는다. */
export const interruptedOf = (jobs: readonly BackgroundJob[]): BackgroundJob[] =>
  jobs.filter((j) => j.status === "running" && isRequestType(j.type))
