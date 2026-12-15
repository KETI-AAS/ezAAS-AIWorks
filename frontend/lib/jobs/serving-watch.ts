// 모델 깨우기(서빙 waking → on)를 화면이 아니라 공급자가 지켜보는 순수 부분. React 없음 — 읽기 · 시계 · 저장소는 주입한다.
// 지켜보는 판은 sessionStorage 에 두어 새로고침 뒤에도 이어 지켜본다. 판마다 SSE 를 열지 않고 몇 초에 한 번 상태를 읽는다(출처당 연결 수).
import { MAX_TOTAL_WAIT_MS } from "@/lib/deploy-engine/predict-flow"
import type { DeployEngineResult, ModelVersionStatus } from "@/lib/deploy-engine/client"
import type { JobNote, JobStatus } from "@/lib/background-jobs"
import { deployEntryHref } from "@/lib/registry/model-links"

export const SERVING_WATCH_KEY = "serving-watch-v1"
export const SERVING_POLL_MS = 3000

export type WatchedServing = {
  versionId: number
  modelId: string | number
  /** 활동 제목(모델 이름 · 버전). */
  title: string
  /** 지켜보기 시작한 때(epoch ms). 경과 · 대기 상한은 여기서 센다. */
  startedAt: number
}

/** 작은 추론이 끝났을 때 종 · 토스트에 보이는 글(「추론 준비 완료」 대신). */
export const INFERENCE_DONE_TEXT = "추론 끝"
export const INFERENCE_FAILED_TEXT = "추론 실패"

/** 공급자의 활동 한 줄에 올릴 값(종류 serving). */
export type ServingActivity = {
  id: string
  type: "serving"
  status: JobStatus
  title: string
  href: string
  startedAt: number
  at?: number
  /** 있으면 종 · 토스트가 상태 글 대신 이 글을 보인다(작은 추론의 「추론 끝」 · 「추론 실패」). */
  note?: JobNote
}

type StorageLike = Pick<Storage, "getItem" | "setItem">

export const servingActivityId = (versionId: number) => `serving-${versionId}`
export const servingTitle = (modelName: string, versionId: number) => `${modelName} · 버전 ${versionId}`
export const servingHref = (modelId: string | number) => deployEntryHref(String(modelId))

export type ServingHold = { pending: boolean; failed: string | null }

/** 이 지켜보기에 딸린 작은 추론의 끝난 모양. 그런 추론이 없으면(켜기만 했거나 큰 추론으로 넘어감) null. */
export type InferenceOutcome = "ok" | "failed" | null

export type ServingWatchDeps = {
  read: (versionId: number) => Promise<DeployEngineResult<ModelVersionStatus>>
  upsert: (activity: ServingActivity) => void
  now: () => number
  /** 읽을 때마다 알린다 — 작은 추론 다시 보내기가 on 을 알아챈다. */
  onState?: (versionId: number, state: string) => void
  /** on 이 됐어도 같은 판의 작은 추론이 아직 나가는 중이면 끝내지 않는다(끝 알림이 진짜 끝에 한 번). */
  hold?: (versionId: number) => ServingHold
  /** 이 지켜보기를 시작한 뒤에 시작한 같은 판의 작은 추론이 어떻게 끝났나(since = 지켜보기 시작한 때). 끝 알림 글이 이것으로 「추론 끝」 · 「추론 실패」 가 된다. */
  outcome?: (versionId: number, since: number) => InferenceOutcome
  storage?: StorageLike | null
  maxWaitMs?: number
}

const clean = (raw: unknown): WatchedServing | null => {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.versionId !== "number" || !Number.isFinite(r.versionId)) return null
  if (typeof r.modelId !== "string" && typeof r.modelId !== "number") return null
  if (typeof r.title !== "string" || typeof r.startedAt !== "number" || !Number.isFinite(r.startedAt)) return null
  return { versionId: r.versionId, modelId: r.modelId, title: r.title, startedAt: r.startedAt }
}

export function parseWatched(text: string | null): WatchedServing[] {
  if (!text) return []
  try {
    const v = JSON.parse(text) as unknown
    return Array.isArray(v) ? v.map(clean).filter((w): w is WatchedServing => w !== null) : []
  } catch {
    return []
  }
}

const browserStorage = (): StorageLike | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function createServingWatch(deps: ServingWatchDeps) {
  const watched = new Map<number, WatchedServing>()
  const storage = () => (deps.storage !== undefined ? deps.storage : browserStorage())
  const maxWait = deps.maxWaitMs ?? MAX_TOTAL_WAIT_MS
  let ticking = false

  const save = () => {
    try {
      storage()?.setItem(SERVING_WATCH_KEY, JSON.stringify([...watched.values()]))
    } catch {
      // 저장하지 못하면 새로고침 뒤 다시 지켜보지 못할 뿐이다.
    }
  }

  const running = (w: WatchedServing): ServingActivity => ({
    id: servingActivityId(w.versionId),
    type: "serving",
    status: "running",
    title: w.title,
    href: servingHref(w.modelId),
    startedAt: w.startedAt,
  })

  const settle = (w: WatchedServing, status: JobStatus, detail?: string, note?: JobNote) => {
    watched.delete(w.versionId)
    save()
    deps.upsert({ ...running(w), status, title: detail ? `${w.title} · ${detail}` : w.title, at: deps.now(), ...(note ? { note } : {}) })
  }

  const check = async (w: WatchedServing) => {
    const r = await deps.read(w.versionId)
    if (!watched.has(w.versionId)) return
    if (r.kind === "ok") {
      const s = r.data.serving
      deps.onState?.(w.versionId, s.state)
      if (s.state === "on") {
        const hold = deps.hold?.(w.versionId) ?? { pending: false, failed: null }
        if (hold.pending) return
        const outcome = deps.outcome?.(w.versionId, w.startedAt) ?? null
        if (hold.failed) settle(w, "failed", `추론을 보내지 못했습니다: ${hold.failed}`, { text: INFERENCE_FAILED_TEXT, tone: "err" })
        else if (outcome === "failed") settle(w, "failed", undefined, { text: INFERENCE_FAILED_TEXT, tone: "err" })
        else if (outcome === "ok") settle(w, "completed", undefined, { text: INFERENCE_DONE_TEXT, tone: "ok" })
        else settle(w, "completed")
        return
      }
      if (s.state === "failed") {
        settle(w, "failed", s.error_code ? `켜지지 않았습니다(${s.error_code})` : "켜지지 않았습니다")
        return
      }
      // 꺼져 있고 더 켜질 뜻도 없으면(desired 가 on 이 아님) 켜기는 없던 일이다.
      if (s.state === "off" && s.desired_state !== "on") {
        settle(w, "canceled", "모델이 꺼졌습니다")
        return
      }
    } else if (r.kind === "error" && r.status === 404 && r.code === "model_version.not_found") {
      settle(w, "failed", "버전을 찾지 못했습니다")
      return
    }
    if (deps.now() - w.startedAt >= maxWait) settle(w, "failed", `${Math.round(maxWait / 1000)}초를 기다려도 켜지지 않았습니다`)
  }

  return {
    /** 지켜볼 판을 건다. 이미 지켜보는 판이면 아무것도 바꾸지 않는다(경과가 처음부터 이어진다). */
    watch(w: WatchedServing): boolean {
      if (watched.has(w.versionId)) return false
      watched.set(w.versionId, w)
      save()
      deps.upsert(running(w))
      return true
    },
    /** 저장해 둔 판들을 되살려 다시 지켜본다(새로고침 뒤). 되살린 수. */
    restore(): number {
      let n = 0
      try {
        for (const w of parseWatched(storage()?.getItem(SERVING_WATCH_KEY) ?? null)) {
          if (watched.has(w.versionId)) continue
          watched.set(w.versionId, w)
          deps.upsert(running(w))
          n += 1
        }
      } catch {
        // 읽지 못하면 되살릴 것이 없다.
      }
      return n
    },
    /** 지켜보는 판을 한 바퀴 읽는다. 이미 읽는 중이면 건너뛴다. */
    async tick(): Promise<void> {
      if (ticking) return
      ticking = true
      try {
        for (const w of [...watched.values()]) await check(w)
      } finally {
        ticking = false
      }
    },
    size: () => watched.size,
    has: (versionId: number) => watched.has(versionId),
  }
}

export type ServingWatch = ReturnType<typeof createServingWatch>
