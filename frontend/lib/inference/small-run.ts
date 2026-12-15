// 작은 추론 한 번을 화면이 아니라 공급자가 쥐고 보내는 부분. React 없음 — 시계 · 보내기 · 타이머는 모두 주입한다.
// 모델이 아직 켜지는 중이면(503) 잠시 뒤 같은 요청(같은 키 · 같은 저장 객체 번호)을 다시 보낸다. 화면이 사라져도 이 고리는 이어지고,
// 끝난 결과는 화면이 돌아와 받아 가기 전까지 여기 남는다(받아 간 뒤에는 화면이 쥔다). 작은 추론을 엔진 잡으로 바꾸지 않는다.
// 줄 입력은 보내기 전에 판 상태를 읽는다(registry 0271). 꺼져 있으면 깨우기를 한 번 부르고, 켜질 때까지 predict 를 보내지 않는다 —
// 엔진은 꺼진 판에 온 predict 에 깨우기 503 을 주고, 브라우저는 그 503 을 콘솔 오류로 찍는다.
import type { DeployEngineResult, PredictAccepted, PredictResponse } from "@/lib/deploy-engine/client"
import { isNotServed } from "@/lib/deploy-engine/client"
import { servingFailureMessage } from "@/lib/deploy-engine/messages"
import { MAX_TOTAL_WAIT_MS, failNotice, nextWait } from "@/lib/deploy-engine/predict-flow"
import type { Notice } from "@/lib/inference/run-machine"
import { sendOnce, type SendDeps } from "@/lib/inference/send"

export const FILE_ROUTE_MISSING = "AI 엔진이 아직 파일 입력 경로를 주지 않습니다."

export type SmallRunRequest = {
  /** 같은 키는 같은 일이다 — 다시 보내도 엔진이 두 번 돌리지 않는다. */
  key: string
  versionId: number
  compositionId: number
  /** 파일 입력이면 이미 올린 저장 객체 번호(다시 올리지 않는다). */
  storageObjectId: number | null
  rows: Record<string, unknown>[]
  /** 첫 시도를 한 때(epoch ms). 대기 상한을 여기서부터 센다. */
  startedAt: number
  modelId: string | number
  title: string
}

export type SmallRunState =
  | { kind: "sending" }
  | { kind: "waiting"; notice: Notice }
  | { kind: "ok"; resultId: number; predictions: unknown[]; provenance?: unknown; at: number }
  | { kind: "accepted"; jobId: number; data: Partial<PredictAccepted> }
  | { kind: "failed"; notice: Notice; at: number }

export type SmallRun = { request: SmallRunRequest; state: SmallRunState }
export type SmallRunListener = (run: SmallRun) => void

export const isSettledRun = (s: SmallRunState): boolean => s.kind === "ok" || s.kind === "accepted" || s.kind === "failed"

/** 판 상태 읽기 · 깨우기. 없으면 예전처럼 곧장 보내고 503 이면 Retry-After 뒤 다시 보낸다. */
export type ServingDeps = {
  read: (versionId: number) => Promise<DeployEngineResult<{ serving: { state: string; error_code?: string | null } }>>
  wake: (versionId: number) => Promise<DeployEngineResult<unknown>>
}

/** 켜지기를 기다리며 판 상태를 다시 읽는 간격. 서빙 지켜보기(SERVING_POLL_MS)와 같다. 켜짐 알림이 오면 기다리지 않는다. */
export const SERVING_RECHECK_MS = 3000

export const WAKING_NOTICE: Notice = { code: "inference.model_waking", message: "모델을 깨우는 중입니다. 켜지면 바로 추론을 보냅니다." }

export type SmallRunDeps = {
  send: SendDeps
  serving?: ServingDeps
  now: () => number
  setTimer: (fn: () => void, ms: number) => unknown
  clearTimer: (timer: unknown) => void
  /** 기다림에 들어갈 때마다. 공급자가 서빙 지켜보기를 건다. */
  onWaiting?: (run: SmallRun) => void
  /** 끝났을 때. seen 이 false 면 받아 볼 화면이 없었다 — 공급자가 끝 알림을 낸다. */
  onSettled?: (run: SmallRun, seen: boolean) => void
}

// ready: 판이 켜진 것을 봤다(줄 입력은 이때만 predict 를 보낸다). woke: 이 실행이 깨우기를 이미 불렀다.
type Entry = { run: SmallRun; timer: unknown; busy: boolean; delivered: boolean; lastServing: string | undefined; ready: boolean; woke: boolean }

export function createSmallRuns(deps: SmallRunDeps) {
  const entries = new Map<number, Entry>()
  const listeners = new Map<number, Set<SmallRunListener>>()

  const emit = (e: Entry) => {
    const set = listeners.get(e.run.request.versionId)
    const seen = !!set && set.size > 0
    if (set) for (const l of [...set]) l(e.run)
    if (isSettledRun(e.run.state)) {
      e.delivered = seen
      deps.onSettled?.(e.run, seen)
    } else if (e.run.state.kind === "waiting") {
      deps.onWaiting?.(e.run)
    }
  }

  const set = (e: Entry, state: SmallRunState) => {
    e.run = { request: e.run.request, state }
    emit(e)
  }

  const stale = (e: Entry, key: string) => entries.get(e.run.request.versionId) !== e || e.run.request.key !== key

  // 켜지기를 기다린다: 다음 확인을 걸고(상한까지) 기다림 상태를 알린다. 상한을 넘었으면 까닭 글로 끝낸다.
  const holdForServing = (e: Entry, notice: Notice) => {
    const at = deps.now()
    const elapsed = at - e.run.request.startedAt
    const left = MAX_TOTAL_WAIT_MS - elapsed
    if (left <= 0) {
      const secs = Math.round(elapsed / 1000)
      set(e, { kind: "failed", at, notice: { code: "wait.timeout", message: `${secs}초를 기다려도 모델이 켜지지 않아 추론을 보내지 않았습니다. 잠시 뒤 다시 시도해 주세요.`, detail: notice.message } })
      return
    }
    e.timer = deps.setTimer(() => void attempt(e), Math.min(SERVING_RECHECK_MS, left))
    set(e, { kind: "waiting", notice })
  }

  // 줄 입력의 보내기 전 확인. 켜져 있으면 ready 로 두고 true(곧장 보낸다). 아니면 깨우기 · 기다림을 걸고 false.
  // 상태를 못 읽으면 예전 길(보내 보고 503 이면 기다림)로 간다 — 읽기 실패로 추론을 막지 않는다.
  const gate = async (e: Entry, serving: ServingDeps): Promise<boolean> => {
    const key = e.run.request.key
    const versionId = e.run.request.versionId
    let r: Awaited<ReturnType<ServingDeps["read"]>>
    try {
      r = await serving.read(versionId)
    } catch {
      r = { kind: "error", status: 0, code: "relay.unreachable", message: "", retryable: true, deMessage: null }
    }
    if (stale(e, key)) return false
    if (r.kind !== "ok") {
      e.ready = true
      return true
    }
    const { state, error_code } = r.data.serving
    e.lastServing = state
    if (state === "on") {
      e.ready = true
      return true
    }
    if (state === "failed" && e.woke) {
      // 이 실행이 깨운 판이 실패로 끝났다. 다시 깨우지 않고 까닭을 보인다.
      set(e, { kind: "failed", at: deps.now(), notice: { code: error_code || "serving.failed", message: `모델을 켜지 못했습니다. ${servingFailureMessage(error_code)}` } })
      return false
    }
    if (state === "off" || state === "failed") {
      let w: Awaited<ReturnType<ServingDeps["wake"]>>
      try {
        w = await serving.wake(versionId)
      } catch {
        w = { kind: "error", status: 0, code: "relay.unreachable", message: "모델 깨우기를 보내지 못했습니다.", retryable: true, deMessage: null }
      }
      if (stale(e, key)) return false
      // 사이에 꺼지는 중이 됐으면(409 cannot_wake) 꺼진 뒤 다시 깨운다. 그 밖의 거절은 까닭 그대로 끝낸다.
      if (w.kind === "error" && w.code !== "serving.cannot_wake") {
        set(e, { kind: "failed", at: deps.now(), notice: failNotice(w) })
        return false
      }
      if (w.kind === "ok") e.woke = true
      holdForServing(e, WAKING_NOTICE)
      return false
    }
    // waking: 이미 켜는 중. sleeping: 꺼지는 중에는 켤 수 없어 꺼진 뒤 깨운다.
    holdForServing(e, state === "sleeping" ? { code: "inference.model_sleeping", message: "모델이 꺼지는 중입니다. 꺼지면 다시 깨워 추론을 보냅니다." } : WAKING_NOTICE)
    return false
  }

  const attempt = async (e: Entry) => {
    if (e.busy || isSettledRun(e.run.state)) return
    e.busy = true
    deps.clearTimer(e.timer)
    e.timer = null
    const req = e.run.request
    if (!e.ready && req.storageObjectId === null && deps.serving) {
      const go = await gate(e, deps.serving)
      if (stale(e, req.key)) return
      if (!go) {
        e.busy = false
        return
      }
    }
    let r: Awaited<ReturnType<typeof sendOnce>>
    try {
      r = await sendOnce(deps.send, { versionId: req.versionId, compositionId: req.compositionId, storageObjectId: req.storageObjectId, rows: req.rows, key: req.key })
    } catch {
      r = { kind: "error", status: 0, code: "relay.unreachable", message: "추론 요청을 보내지 못했습니다.", retryable: true, deMessage: null }
    }
    // 그 사이 새 실행으로 바뀌었으면 이 답은 버린다.
    if (entries.get(req.versionId) !== e || e.run.request.key !== req.key) return
    e.busy = false
    const at = deps.now()
    if (r.kind === "ok") {
      const data = r.data as Partial<PredictResponse & PredictAccepted> | null
      if (r.status === 200 && data && Array.isArray(data.predictions)) {
        set(e, { kind: "ok", resultId: Number(data.result_id), predictions: data.predictions, provenance: data.provenance, at })
      } else if (r.status === 202 && data && typeof data.job_id === "number") {
        set(e, { kind: "accepted", jobId: data.job_id, data })
      } else {
        set(e, { kind: "failed", notice: { code: "relay.unexpected_body", message: "AI 엔진의 답을 읽지 못했습니다." }, at })
      }
      return
    }
    if (r.kind === "wait") {
      // 켜진 것을 봤는데도 503 이면 다시 상태부터 읽는다(줄 입력은 켜진 것을 본 뒤에만 다시 보낸다).
      if (deps.serving && req.storageObjectId === null) e.ready = false
      const decision = nextWait(at - req.startedAt, r.retryAfterSeconds)
      if (!decision.retry) {
        set(e, { kind: "failed", at, notice: { code: "wait.timeout", message: `${Math.round((at - req.startedAt) / 1000)}초를 기다려도 끝나지 않았습니다. ${r.message}` } })
        return
      }
      e.timer = deps.setTimer(() => void attempt(e), decision.delayMs)
      set(e, { kind: "waiting", notice: { code: r.code, message: r.message } })
      return
    }
    if (req.storageObjectId !== null && isNotServed(r)) {
      set(e, { kind: "failed", at, notice: { code: "inference.file_route_missing", message: FILE_ROUTE_MISSING } })
      return
    }
    set(e, { kind: "failed", at, notice: failNotice(r) })
  }

  return {
    /** 새 실행을 시작한다. 같은 판의 옛 실행(타이머 포함)은 버린다. */
    start(request: SmallRunRequest): void {
      const old = entries.get(request.versionId)
      if (old) deps.clearTimer(old.timer)
      const e: Entry = { run: { request, state: { kind: "sending" } }, timer: null, busy: false, delivered: false, lastServing: undefined, ready: false, woke: false }
      entries.set(request.versionId, e)
      emit(e)
      void attempt(e)
    },
    /** 이 판의 실행을 받아 본다. 돌고 있거나 아직 아무도 받지 않은 끝난 결과면 바로 한 번 알려 준다. 돌려주는 것은 구독 해제. */
    subscribe(versionId: number, listener: SmallRunListener): () => void {
      let set = listeners.get(versionId)
      if (!set) listeners.set(versionId, (set = new Set()))
      set.add(listener)
      const e = entries.get(versionId)
      if (e && (!isSettledRun(e.run.state) || !e.delivered)) {
        if (isSettledRun(e.run.state)) e.delivered = true
        listener(e.run)
      }
      return () => {
        set.delete(listener)
      }
    },
    /** 서빙 상태를 알린다. on 이 아니던 판이 on 이 된 순간 기다리는 실행은 다음 때를 기다리지 않고 바로 다시 보낸다.
     *  꺼지는 중을 기다리던 실행은 off 가 된 순간 바로 깨운다. 실패가 되면 바로 상태를 읽어 까닭을 보인다. */
    notifyServing(versionId: number, state: string): void {
      const e = entries.get(versionId)
      if (!e) return
      const was = e.lastServing
      e.lastServing = state
      if (e.run.state.kind !== "waiting" || state === was) return
      if (state === "on") {
        e.ready = true
        void attempt(e)
      } else if (!e.ready && (state === "off" || state === "failed")) {
        void attempt(e)
      }
    },
    /** 이 판의 보내기가 아직 끝나지 않았나 · 실패로 끝났나(서빙 지켜보기가 끝 알림 글을 정한다). */
    holdOf(versionId: number): { pending: boolean; failed: string | null } {
      const e = entries.get(versionId)
      if (!e) return { pending: false, failed: null }
      const s = e.run.state
      // 화면이 이미 받아 본 실패는 다시 알리지 않는다.
      return { pending: !isSettledRun(s), failed: s.kind === "failed" && !e.delivered ? s.notice.message : null }
    },
    /** since 이후에 시작한 이 판의 실행이 끝난 모양: ok(결과 나옴) · failed · null(아직 · 없음 · 큰 추론으로 넘어감). 옛 실행은 세지 않는다. */
    outcomeOf(versionId: number, since: number): "ok" | "failed" | null {
      const run = entries.get(versionId)?.run
      if (!run || run.request.startedAt < since) return null
      return run.state.kind === "ok" ? "ok" : run.state.kind === "failed" ? "failed" : null
    },
    get(versionId: number): SmallRun | null {
      return entries.get(versionId)?.run ?? null
    },
  }
}

export type SmallRuns = ReturnType<typeof createSmallRuns>
