"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getModelVersion, getPrepJob, prepJobEventsUrl, type ModelVersionStatus, type PrepJobBody } from "@/lib/deploy-engine/client"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"

const TERMINAL = new Set(["succeeded", "failed"])
const POLL_MS = 3000
// 확인 필요로 끝난 판은 관리자가 정할 때까지 모델 판을 이 간격으로 다시 읽는다(잡 상태는 결정 뒤에도 그대로라 잡을 읽어서는 알 수 없다).
const REVIEW_POLL_MS = 5000

// 올리기 잡 하나를 따라간다. SSE 로 듣다가 끊기면 GET 으로 상태를 다시 읽고,
// 잡이 끝나면(성공 · 실패) 모델 판 상태를 읽어 readiness 를 준다.
export function usePrepJob(jobId: number | null, versionId: number | null) {
  const [job, setJob] = useState<PrepJobBody | null>(null)
  const [version, setVersion] = useState<ModelVersionStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loaded = useRef(false)

  const readJob = useCallback(async () => {
    if (jobId === null) return
    const r = await getPrepJob(jobId)
    if (r.kind === "ok") {
      setJob(r.data)
      setError(null)
    } else {
      setError(r.message)
    }
  }, [jobId])

  const readVersion = useCallback(async () => {
    if (versionId === null) return
    const r = await getModelVersion(versionId)
    if (r.kind === "ok") setVersion(r.data)
    else setError(r.message)
  }, [versionId])

  const finished = job !== null && TERMINAL.has(job.status)

  useEffect(() => {
    if (jobId === null) return
    loaded.current = false
    setJob(null)
    setVersion(null)
    void readJob()
  }, [jobId, readJob])

  // 끝나면 판정을 읽는다.
  useEffect(() => {
    if (finished && !loaded.current) {
      loaded.current = true
      void readVersion()
    }
  }, [finished, readVersion])

  // 확인 필요로 끝났고 아직 아무도 정하지 않았으면 관리자의 결정이 올 때까지 판 상태를 다시 읽는다. 정하면 멈춘다(되돌릴 수 없다).
  const waitingReview = isNeedsReviewJob(job) && version !== null && !version.review
  useEffect(() => {
    if (!waitingReview) return
    const id = window.setInterval(() => void readVersion(), REVIEW_POLL_MS)
    return () => window.clearInterval(id)
  }, [waitingReview, readVersion])

  // 끝나기 전: SSE 로 듣고, 끊기면 GET 으로 다시 읽는다.
  useEffect(() => {
    if (jobId === null || finished) return
    let poll: number | null = null
    const es = new EventSource(prepJobEventsUrl(jobId))
    const check = () => void readJob()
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
  }, [jobId, finished, readJob])

  return { job, version, error, finished }
}
