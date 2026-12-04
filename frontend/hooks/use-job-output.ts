"use client"

import { useEffect, useState } from "react"

import { getInferenceJobLogs, getTrainRunLogs, inferenceJobLogEventsUrl, trainRunLogEventsUrl } from "@/lib/de/client"
import { appendOutput, EMPTY_OUTPUT, type OutputBatch, type OutputState } from "@/lib/training/output-lines"

const RETRY_MS = 3000

export type JobOutputKind = "train-runs" | "inference-jobs"

export type JobOutputView = OutputState & {
  // idle: 열지 않음(잡 번호 없음 · 꺼 둠) · loading: 처음 읽는 중 · live: 새 줄을 기다림 · done: 더 올 줄 없음 · expired: 보존 기간 지남
  phase: "idle" | "loading" | "live" | "done" | "expired"
  error: string | null
}

const START: JobOutputView = { ...EMPTY_OUTPUT, phase: "loading", error: null }
const IDLE: JobOutputView = { ...EMPTY_OUTPUT, phase: "idle", error: null }

// 잡 종류별 줄 api · 줄 흐름 주소. 줄 모양과 규칙은 같다(계약 7장).
const SOURCES = {
  "train-runs": { read: getTrainRunLogs, eventsUrl: trainRunLogEventsUrl },
  "inference-jobs": { read: getInferenceJobLogs, eventsUrl: inferenceJobLogEventsUrl },
} as const

// 잡(학습 · 추론)의 프로그램 출력 줄. 쌓인 줄을 줄 api 로 읽고(more=false 까지), 새 줄은 줄 흐름(SSE log)으로 받는다.
// 끊기면 3초 뒤 마지막 순번부터 줄 api 로 따라잡고 다시 연다. end 를 받았는데 가운데 생략이 있었으면
// 처음부터 다시 읽어 갈아 끼운다(엔진이 뒤쪽의 오래된 줄을 지우므로 이어 받은 것과 다를 수 있다).
// 상태 흐름(use-train-run)과 따로 연다 — 그쪽은 잡이 끝나면 바로 닫고, 줄 흐름은 end 까지 열려야 한다.
// jobId 가 null 이거나 enabled 가 false 이면 아무 것도 열지 않는다(idle) — 접힌 로그 창이 연결을 늘리지 않게.
export function useJobOutput(kind: JobOutputKind, jobId: number | null, enabled = true): JobOutputView {
  const [view, setView] = useState<JobOutputView>(enabled && jobId !== null ? START : IDLE)

  useEffect(() => {
    if (jobId === null || !enabled) {
      setView(IDLE)
      return
    }
    const source = SOURCES[kind]
    let alive = true
    let es: EventSource | null = null
    let timer: number | null = null
    let output = EMPTY_OUTPUT

    const show = (phase: JobOutputView["phase"], error: string | null = null) => {
      if (alive) setView({ ...output, phase, error })
    }
    const later = (fn: () => void) => {
      if (alive) timer = window.setTimeout(fn, RETRY_MS)
    }

    // from 뒤의 쌓인 줄을 끝까지 읽는다. 읽지 못하면 null, 보존 기간이 지났으면 "expired".
    const readAll = async (from: OutputState): Promise<OutputState | "expired" | { error: string; status: number }> => {
      let acc = from
      for (;;) {
        const r = await source.read(jobId, acc.lastSeq)
        if (r.kind !== "ok") return { error: r.message, status: r.kind === "error" ? r.status : 0 }
        if (r.data.expired) return "expired"
        const before = acc.lastSeq
        acc = appendOutput(acc, r.data)
        if (!r.data.more || acc.lastSeq === before || !alive) return acc
      }
    }

    const listen = () => {
      es = new EventSource(source.eventsUrl(jobId, output.lastSeq))
      es.addEventListener("log", (e) => {
        output = appendOutput(output, JSON.parse((e as MessageEvent<string>).data) as OutputBatch)
        show("live")
      })
      es.addEventListener("end", () => {
        es?.close()
        void finish()
      })
      es.onerror = () => {
        es?.close()
        later(() => void catchUp())
      }
    }

    const finish = async () => {
      if (!output.truncated) return show("done")
      const fresh = await readAll(EMPTY_OUTPUT)
      if (!alive) return
      if (fresh === "expired") {
        output = EMPTY_OUTPUT
        return show("expired")
      }
      if ("error" in fresh) {
        show("live", fresh.error)
        return later(() => void finish())
      }
      output = fresh
      show("done")
    }

    const catchUp = async () => {
      const got = await readAll(output)
      if (!alive) return
      if (got === "expired") {
        output = EMPTY_OUTPUT
        return show("expired")
      }
      if ("error" in got) {
        show("live", got.error)
        // 없는 잡 · 남의 잡은 다시 물어도 같다.
        if (got.status !== 404) later(() => void catchUp())
        return
      }
      output = got
      show("live")
      listen()
    }

    setView(START)
    void catchUp()
    return () => {
      alive = false
      es?.close()
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [kind, jobId, enabled])

  return view
}
