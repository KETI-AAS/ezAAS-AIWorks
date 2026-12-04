// 작은 추론 한 번을 화면이 아니라 공급자가 쥐고 보내는 부분. React 없음 — 시계 · 보내기 · 타이머는 모두 주입한다.
// 모델이 아직 켜지는 중이면(503) 잠시 뒤 같은 요청(같은 키 · 같은 저장 객체 번호)을 다시 보낸다. 화면이 사라져도 이 고리는 이어지고,
// 끝난 결과는 화면이 돌아와 받아 가기 전까지 여기 남는다(받아 간 뒤에는 화면이 쥔다). 작은 추론을 엔진 잡으로 바꾸지 않는다.
import { isNotServed, type PredictAccepted, type PredictResponse } from "@/lib/de/client"
import { failNotice, nextWait } from "@/lib/de/predict-flow"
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

export type SmallRunDeps = {
  send: SendDeps
  now: () => number
  setTimer: (fn: () => void, ms: number) => unknown
  clearTimer: (timer: unknown) => void
  /** 기다림에 들어갈 때마다. 공급자가 서빙 지켜보기를 건다. */
  onWaiting?: (run: SmallRun) => void
  /** 끝났을 때. seen 이 false 면 받아 볼 화면이 없었다 — 공급자가 끝 알림을 낸다. */
  onSettled?: (run: SmallRun, seen: boolean) => void
}

type Entry = { run: SmallRun; timer: unknown; busy: boolean; delivered: boolean; lastServing: string | undefined }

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

  const attempt = async (e: Entry) => {
    if (e.busy || isSettledRun(e.run.state)) return
    e.busy = true
    deps.clearTimer(e.timer)
    e.timer = null
    const req = e.run.request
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
      const decision = nextWait(at - req.startedAt, r.retryAfterSeconds)
      if (!decision.retry) {
        set(e, { kind: "failed", at, notice: { code: "wait.timeout", message: `${Math.round((at - req.startedAt) / 1000)}초를 기다려도 끝나지 않았습니다. ${r.message}` } })
        return
      }
      e.timer = deps.setTimer(() => void attempt(e), decision.delayMs)
      set(e, { kind: "waiting", notice: { code: r.code, message: r.message, retryAfterSeconds: r.retryAfterSeconds } })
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
      const e: Entry = { run: { request, state: { kind: "sending" } }, timer: null, busy: false, delivered: false, lastServing: undefined }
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
    /** 서빙 상태를 알린다. on 이 아니던 판이 on 이 된 순간 기다리는 실행은 다음 때를 기다리지 않고 바로 다시 보낸다. */
    notifyServing(versionId: number, state: string): void {
      const e = entries.get(versionId)
      if (!e) return
      const was = e.lastServing
      e.lastServing = state
      if (state === "on" && was !== "on" && e.run.state.kind === "waiting") void attempt(e)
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
