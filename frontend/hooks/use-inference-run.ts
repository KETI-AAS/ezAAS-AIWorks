"use client"

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"

import {
  cancelInferenceJob,
  getInferenceJob,
  getInferenceResult,
  getJobResult,
  isNotServed,
  jobEventsUrl,
  submitInferenceJob,
  type JobBody,
  type PredictAccepted,
} from "@/lib/de/client"
import { messageForError } from "@/lib/de/messages"
import { failNotice } from "@/lib/de/predict-flow"
import { uploadInputFile } from "@/lib/inference/file-upload"
import { readJobParams, writeJobParams } from "@/lib/inference/job-url"
import { weakestProvenance, type Provenance } from "@/lib/inference/provenance"
import { INITIAL, isTerminalStatus, reduce, shownDuration, type JobInfo, type ResultKind } from "@/lib/inference/run-machine"
import { createSettleGate } from "@/lib/inference/settle-gate"
import { inferenceScreenHref, requestActivityId, settleUpload, type TrackSpec } from "@/lib/jobs/request-activity"
import { FILE_ROUTE_MISSING, type SmallRun, type SmallRuns } from "@/lib/inference/small-run"

// 이 탭에서 끝난 실행. 이력 경로를 DE 가 아직 주지 않을 때만 이력 탭이 쓴다.
export type LocalRun = {
  startedAt: number
  resultId: number
  createdAt: string
  inputRows: number
  predictionCount: number
  executionMs: number
  fromJob: boolean
  kind: ResultKind
  predictions: unknown[]
  storageObjectId: number | null
  provenance: Provenance | null
}

const newKey = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

// 주소에 잡 번호와 (있으면) 앞 조각 결과 번호를 적는다. 새로 고쳐도 같은 모습으로 다시 붙으려고.
function setJobParam(id: number | null, doneResultId: number | null = null) {
  try {
    const url = new URL(window.location.href)
    writeJobParams(url, id, doneResultId)
    window.history.replaceState(window.history.state, "", url)
  } catch {
    // 주소를 못 고쳐도 실행은 계속된다.
  }
}

export function toJobInfo(id: number, body: JobBody): JobInfo {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
  const code = body.error?.code
  return {
    id,
    status: body.status,
    processed: num(body.processed),
    total: num(body.total),
    queuePosition: num(body.queue_position),
    attempt: num(body.attempt),
    restarted: body.restarted === true,
    silentSeconds: num(body.silent_seconds),
    error:
      code || body.error?.message
        ? { code: code ?? "job.failed", message: body.error?.message || messageForError(code, 500) }
        : null,
  }
}

export { FILE_ROUTE_MISSING }

// 작은 추론 보내기 · 다시 보내기는 공급자(runs)가 쥔다. 화면은 시작하고 구독해 결과를 받아 본다 — 떠났다 돌아와도 이어진다.
// onAdopt 는 돌아와서 이어받은 실행의 입력 줄을 알린다(결과 옆에 보일 값).
export type HeldRuns = {
  runs: SmallRuns
  modelId: string | number
  title: string
  onAdopt?: (rows: Record<string, unknown>[]) => void
  /** 파일을 올리는 동안을 공급자 활동으로 올린다(위 띠 칩 · 떠나기 경고 「끊깁니다」). 없으면 올리기만 한다. */
  track?: <T,>(spec: TrackSpec<T>) => Promise<T>
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// servingState 가 on 으로 바뀌면 Retry-After 를 기다리지 않고 바로 다시 보낸다. onWait 은 상태를 새로 읽을 때 쓴다.
// 줄 수 상한은 화면이 두지 않는다. 너무 많으면 DE 가 400 으로 돌려주고 그 문구를 그대로 보인다.
export function useInferenceRun(
  versionId: number | null,
  compositionId: number | null,
  servingState: string | undefined,
  onWait: () => void,
  onJobStarted: ((jobId: number, doneResultId: number | null) => void) | undefined,
  held: HeldRuns,
) {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const [session, setSession] = useState<LocalRun[]>([])
  const alive = useRef(true)
  const busy = useRef(false)
  // 다시 붙을 때 앞 조각을 읽는 일. 결과를 합치기 전에 끝나 있어야 한다.
  const doneGate = useRef<Promise<void>>(Promise.resolve())
  const rowsRef = useRef<Record<string, unknown>[]>([])
  const keyRef = useRef("")
  // 파일 입력이면 올린 저장 객체 번호. 503 뒤 다시 보낼 때 같은 번호를 쓰고 다시 올리지 않는다.
  const storageIdRef = useRef<number | null>(null)
  const startRef = useRef(0)
  const stateRef = useRef(state)
  const onWaitRef = useRef(onWait)
  const onStartedRef = useRef(onJobStarted)
  const heldRef = useRef(held)
  useEffect(() => {
    stateRef.current = state
    onWaitRef.current = onWait
    onStartedRef.current = onJobStarted
    heldRef.current = held
  })

  // 결과 번호 → 본문. predictions 가 null 이면 파일로 저장된 결과다. 본문 경로가 없으면 번호만 보인다.
  const loadResult = useCallback(async (jobId: number) => {
    await doneGate.current
    if (!alive.current) return
    const jr = await getJobResult(jobId)
    if (!alive.current) return
    if (jr.kind !== "ok") {
      dispatch({ type: "read_failed", message: jr.message })
      return
    }
    const resultId = jr.data.result_id
    const body = await getInferenceResult(resultId)
    if (!alive.current) return
    const now = Date.now()
    // 잡 결과와 결과 본문의 출처 중 약한 쪽. 본문을 못 읽었으면 잡 결과의 값만.
    const provenance = weakestProvenance(body.kind === "ok" ? [jr.data.provenance, body.data.provenance] : [jr.data.provenance])
    if (body.kind === "ok") {
      const p = body.data.predictions
      dispatch(
        Array.isArray(p)
          ? { type: "result", resultId, kind: "rows", predictions: p, storageObjectId: null, executionMs: body.data.execution_ms ?? null, now, provenance }
          : { type: "result", resultId, kind: "file", predictions: null, storageObjectId: body.data.storage_object_id ?? null, executionMs: body.data.execution_ms ?? null, now, provenance },
      )
    } else if (isNotServed(body)) {
      dispatch({ type: "result", resultId, kind: "missing", predictions: null, storageObjectId: null, executionMs: null, now, provenance })
    } else {
      dispatch({ type: "read_failed", message: body.message })
    }
  }, [])

  // 잡 상태를 읽어 끝났는지 본다. poll 이면 끝날 때까지 2초마다 다시 읽는다(SSE 가 끊겨 닫힌 경우).
  // 더 읽을 필요가 없으면 true. 끝나지 않았는데 poll 이 아니라서 멈췄으면 false 이고, 그 사이 들어온 요청이 있으면 한 번 더 돈다.
  const settlePass = useCallback(
    async (jobId: number, poll: boolean): Promise<boolean> => {
      let fails = 0
      while (alive.current) {
        const r = await getInferenceJob(jobId)
        if (!alive.current) return true
        if (r.kind === "ok") {
          fails = 0
          const job = toJobInfo(jobId, r.data)
          dispatch({ type: "settled", job, now: Date.now() })
          if (job.status === "succeeded") await loadResult(jobId)
          if (isTerminalStatus(job.status)) return true
          if (!poll) return false
          await sleep(2000)
          continue
        }
        if (r.kind === "error" && r.status === 404) {
          dispatch({ type: "fail", notice: { code: r.code, message: r.message }, now: Date.now() })
          return true
        }
        fails += 1
        if (fails >= 3) {
          dispatch({ type: "read_failed", message: `작업 상태를 읽지 못했습니다. ${r.message}` })
          return true
        }
        await sleep(1500)
      }
      return true
    },
    [loadResult],
  )
  const settle = useMemo(() => createSettleGate(settlePass), [settlePass])

  // 202 로 잡이 접수됐을 때 화면 상태와 주소, 배경 추적을 한 곳에서 시작한다. 줄 길과 파일 길이 같이 쓴다.
  const acceptJob = useCallback((data: Partial<PredictAccepted>, jobId: number) => {
    dispatch({
      type: "accepted",
      jobId,
      status: data.status ?? "queued",
      doneResultId: typeof data.done_result_id === "number" ? data.done_result_id : null,
      donePredictions: Array.isArray(data.done_predictions) ? data.done_predictions : [],
      doneProvenance: data.done_provenance,
    })
    const doneId = typeof data.done_result_id === "number" ? data.done_result_id : null
    setJobParam(jobId, doneId)
    onStartedRef.current?.(jobId, doneId)
  }, [])

  // 보내기는 공급자가 한다. 503 이면 공급자가 잠시 뒤 같은 요청(같은 키 · 같은 저장 객체 번호)을 다시 보내고,
  // 이 화면은 그 상태를 구독해 reducer 에 옮길 뿐이다(아래 구독 효과).
  const attempt = useCallback(() => {
    if (versionId === null || compositionId === null) return
    heldRef.current.runs.start({
      key: keyRef.current,
      versionId,
      compositionId,
      storageObjectId: storageIdRef.current,
      rows: rowsRef.current,
      startedAt: startRef.current,
      modelId: heldRef.current.modelId,
      title: heldRef.current.title,
    })
  }, [versionId, compositionId])

  const run = useCallback(
    (rows: Record<string, unknown>[]) => {
      const p = stateRef.current.phase
      if (busy.current || p === "uploading" || p === "sending" || p === "waiting" || p === "job") return
      rowsRef.current = rows
      storageIdRef.current = null
      keyRef.current = newKey()
      startRef.current = Date.now()
      setJobParam(null)
      dispatch({ type: "start", rows, now: startRef.current })
      attempt()
    },
    [attempt],
  )

  // 입력 파일 올리기. 올리는 동안은 공급자 활동(종류 upload)이라 칩에 남고, 새로고침 · 탭 닫기가 끊는다(breaksOnLeave).
  // 올리는 사이 이 화면을 떠났다면 다음 걸음은 나가지 않으므로 그 말을 끝 알림에 적는다.
  const upload = useCallback((file: File) => {
    const h = heldRef.current
    if (!h.track) return uploadInputFile(file)
    return h.track({
      id: requestActivityId("upload", Date.now(), Math.random().toString(36).slice(2, 6)),
      type: "upload",
      title: file.name,
      breaksOnLeave: true, // 새로고침 · 탭 닫기가 올리기를 끊는다
      stopsOnNavigate: true, // 앱 안 이동은 올리기를 끊지 않지만 다음 걸음(추론 보내기)이 안 나간다
      run: () => uploadInputFile(file),
      settle: (r) => settleUpload(file.name, r, alive.current, inferenceScreenHref(h.modelId)),
    })
  }, [])

  // 파일 입력: 먼저 올려 저장 객체 번호를 받고, 그 번호로 predict-file 을 부른다. 올리지 못하면 거기서 멈추고 파일은 그대로 남는다.
  const runFile = useCallback(
    async (file: File, rows: Record<string, unknown>[]) => {
      const p = stateRef.current.phase
      if (busy.current || p === "uploading" || p === "sending" || p === "waiting" || p === "job") return
      rowsRef.current = rows
      storageIdRef.current = null
      keyRef.current = newKey()
      startRef.current = Date.now()
      setJobParam(null)
      dispatch({ type: "start", rows, now: startRef.current, upload: true })
      const up = await upload(file)
      if (!alive.current) return
      if (!up.ok) {
        dispatch({ type: "fail", notice: { code: up.code, message: up.message }, now: Date.now() })
        return
      }
      storageIdRef.current = up.storageObjectId
      dispatch({ type: "uploaded" })
      attempt()
    },
    [attempt, upload],
  )

  // 표 파일 그대로 큰 추론: 올리고 → 잡으로 넣는다. 넣기는 다시 시도하지 않고 엔진 문구를 그대로 보인다.
  const runTableFile = useCallback(
    async (file: File, rows: Record<string, unknown>[]) => {
      const p = stateRef.current.phase
      if (busy.current || versionId === null || compositionId === null) return
      if (p === "uploading" || p === "sending" || p === "waiting" || p === "job") return
      busy.current = true
      rowsRef.current = rows
      storageIdRef.current = null
      keyRef.current = newKey()
      startRef.current = Date.now()
      setJobParam(null)
      dispatch({ type: "start", rows, now: startRef.current, upload: true })
      const up = await upload(file)
      if (!alive.current) return
      if (!up.ok) {
        busy.current = false
        dispatch({ type: "fail", notice: { code: up.code, message: up.message }, now: Date.now() })
        return
      }
      dispatch({ type: "uploaded" })
      const r = await submitInferenceJob(versionId, compositionId, up.storageObjectId, rows.length, keyRef.current)
      busy.current = false
      if (!alive.current) return
      const data = r.kind === "ok" ? r.data : null
      if (r.kind === "ok" && r.status === 202 && data && typeof data.job_id === "number") acceptJob(data, data.job_id)
      else if (r.kind === "ok") dispatch({ type: "fail", notice: { code: "relay.unexpected_body", message: "AI 엔진의 답을 읽지 못했습니다." }, now: Date.now() })
      else if (r.kind === "wait") dispatch({ type: "fail", notice: { code: r.code, message: r.message }, now: Date.now() })
      else dispatch({ type: "fail", notice: failNotice(r), now: Date.now() })
    },
    [versionId, compositionId, acceptJob, upload],
  )

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // 공급자가 쥔 실행을 구독한다. 돌아왔을 때 돌고 있거나 아직 받아 가지 않은 끝난 실행이면 이어받아 보인다.
  // on 으로 바뀐 순간에는 공급자에 알려 기다리던 실행을 바로 다시 보내게 한다(이미 on 이었던 채로 기다리는 경우는 Retry-After 시계가 맡는다).
  const adopt = useCallback((run: SmallRun) => {
    if (keyRef.current === run.request.key) return
    keyRef.current = run.request.key
    rowsRef.current = run.request.rows
    storageIdRef.current = run.request.storageObjectId
    startRef.current = run.request.startedAt
    heldRef.current.onAdopt?.(run.request.rows)
    dispatch({ type: "start", rows: run.request.rows, now: run.request.startedAt })
  }, [])
  const runs = held.runs
  useEffect(() => {
    if (versionId === null) return
    return runs.subscribe(versionId, (run) => {
      if (!alive.current) return
      adopt(run)
      const s = run.state
      if (s.kind === "waiting") {
        dispatch({ type: "wait", notice: s.notice })
        onWaitRef.current()
      } else if (s.kind === "ok") {
        dispatch({ type: "ok", resultId: s.resultId, predictions: s.predictions, now: s.at, provenance: s.provenance })
      } else if (s.kind === "accepted") {
        acceptJob(s.data, s.jobId)
      } else if (s.kind === "failed") {
        dispatch({ type: "fail", notice: s.notice, now: s.at })
      }
    })
  }, [runs, versionId, adopt, acceptJob])
  useEffect(() => {
    if (versionId !== null && servingState) runs.notifyServing(versionId, servingState)
  }, [runs, versionId, servingState])

  // 주소의 ?job= 으로 다시 붙는다. 끝났으면 끝난 모습을, 돌고 있으면 이어서 보인다.
  // &done= 이 있으면 앞 조각 결과를 먼저 읽어 잡의 답 앞에 놓는다. 읽지 못하면 그 말을 결과 위에 보인다.
  useEffect(() => {
    const { jobId: id, doneResultId } = readJobParams(window.location.search)
    if (id === null) return
    dispatch({ type: "attach", jobId: id, doneResultId, now: Date.now() })
    if (doneResultId !== null) {
      doneGate.current = (async () => {
        const body = await getInferenceResult(doneResultId)
        if (!alive.current) return
        if (body.kind === "ok" && Array.isArray(body.data.predictions)) {
          dispatch({ type: "done_loaded", predictions: body.data.predictions, provenance: body.data.provenance })
          return
        }
        const why = body.kind === "ok" ? "본문이 파일로 저장돼 있다" : isNotServed(body) ? "AI 엔진이 아직 결과 본문을 주지 않는다" : body.message
        dispatch({
          type: "done_failed",
          message: `앞부분 결과를 읽지 못했습니다(${why}). 아래 줄은 입력 줄과 어긋날 수 있습니다.`,
        })
      })()
    }
    void settle(id, false)
  }, [settle])

  // 돌고 있는 잡의 SSE. 끊겨도 EventSource 가 Last-Event-ID 로 스스로 다시 붙으니 오류로 보지 않는다.
  // 서버가 거절해 아예 닫힌 경우에만 상태 읽기로 넘어간다.
  const jobId = state.phase === "job" ? (state.job?.id ?? null) : null
  useEffect(() => {
    if (jobId === null) return
    const es = new EventSource(jobEventsUrl(jobId))
    let ended = false
    const parse = (e: Event): Record<string, unknown> | null => {
      try {
        const d = JSON.parse((e as MessageEvent<string>).data)
        return typeof d === "object" && d !== null ? d : null
      } catch {
        return null
      }
    }
    const num = (v: unknown) => (typeof v === "number" ? v : null)
    es.addEventListener("state", (e) => {
      const d = parse(e)
      if (!d || typeof d.to_status !== "string") return
      dispatch({
        type: "step",
        step: {
          at: typeof d.at === "string" ? d.at : "",
          from: typeof d.from_status === "string" ? d.from_status : null,
          to: d.to_status,
          reason: typeof d.reason === "string" ? d.reason : null,
        },
      })
    })
    es.addEventListener("progress", (e) => {
      const d = parse(e)
      if (!d) return
      dispatch({
        type: "progress",
        status: typeof d.status === "string" ? d.status : null,
        processed: num(d.processed),
        total: num(d.total),
        queuePosition: num(d.queue_position),
        attempt: num(d.attempt),
        restarted: d.restarted === true,
        silentSeconds: num(d.silent_seconds),
      })
    })
    es.addEventListener("end", () => {
      ended = true
      es.close()
      void settle(jobId, true)
    })
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED && !ended) {
        ended = true
        void settle(jobId, true)
      }
    }
    return () => es.close()
  }, [jobId, settle])

  // 이 탭에서 끝난 실행을 기억한다(이력 경로가 없을 때의 대체).
  const { phase, resultId, resultKind, predictions, startedAt, endedAt, rows, job, storageObjectId, provenance } = state
  const duration = shownDuration(state)
  const durationMs = duration?.ms ?? 0
  useEffect(() => {
    if (phase !== "done" || resultId === null || startedAt === null || resultKind === null) return
    setSession((prev) =>
      prev.some((x) => x.startedAt === startedAt)
        ? prev
        : [
            {
              startedAt,
              resultId,
              createdAt: new Date(endedAt ?? Date.now()).toISOString(),
              inputRows: rows.length,
              predictionCount: predictions.length,
              executionMs: durationMs,
              fromJob: job !== null,
              kind: resultKind,
              predictions,
              storageObjectId,
              provenance,
            },
            ...prev,
          ],
    )
  }, [phase, resultId, resultKind, predictions, startedAt, endedAt, rows, job, storageObjectId, durationMs, provenance])

  const cancel = useCallback(async () => {
    const id = stateRef.current.job?.id
    if (!id) return
    const r = await cancelInferenceJob(id)
    if (!alive.current) return
    if (r.kind === "ok") dispatch({ type: "cancel_requested" })
    else dispatch({ type: "cancel_failed", message: r.kind === "error" ? (r.deMessage ?? r.message) : r.message })
  }, [])

  const retryRead = useCallback(() => {
    const id = stateRef.current.job?.id
    if (id) void settle(id, true)
  }, [settle])

  // 이 화면에서 처음부터 잰 시간, 아니면 다시 붙은 실행의 DE 실행 시간. elapsedFromDe 가 참이면 DE 값이다.
  const elapsedMs = phase === "done" ? (duration?.ms ?? null) : null
  const elapsedFromDe = phase === "done" && duration?.fromDe === true
  return { ...state, elapsedMs, elapsedFromDe, session, run, runFile, runTableFile, cancel, retryRead }
}
