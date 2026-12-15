"use client"

import { useCallback, useEffect, useState } from "react"

import { getTrainRun, trainRunEventsUrl, type JobBody } from "@/lib/deploy-engine/client"
import { isTerminal } from "@/lib/training/run-view"

const POLL_MS = 3000

// 학습 잡 하나를 따라간다. SSE 로 듣다가 끊기면 3초마다 GET 으로 다시 읽고, 끝나면 멈춘다.
export function useTrainRun(jobId: number | null) {
  const [job, setJob] = useState<JobBody | null>(null)
  const [error, setError] = useState<string | null>(null)

  const read = useCallback(async () => {
    if (jobId === null) return
    const r = await getTrainRun(jobId)
    if (r.kind === "ok") {
      setJob(r.data)
      setError(null)
    } else {
      setError(r.message)
    }
  }, [jobId])

  const finished = job !== null && isTerminal(job.status)

  useEffect(() => {
    setJob(null)
    setError(null)
    void read()
  }, [read])

  useEffect(() => {
    if (jobId === null || finished) return
    let poll: number | null = null
    const es = new EventSource(trainRunEventsUrl(jobId))
    const check = () => void read()
    es.addEventListener("state", check)
    es.addEventListener("progress", check)
    es.addEventListener("end", () => {
      es.close()
      check()
    })
    es.onerror = () => {
      es.close()
      if (poll === null) poll = window.setInterval(check, POLL_MS)
    }
    return () => {
      es.close()
      if (poll !== null) window.clearInterval(poll)
    }
  }, [jobId, finished, read])

  return { job, error, finished, reload: read }
}
