"use client"

import { useCallback, useEffect, useRef } from "react"

import { getInferenceJob, type DeployEngineResult, type JobBody } from "@/lib/deploy-engine/client"
import type { JobStatus, JobType } from "@/lib/background-jobs"
import { successSuffix } from "@/lib/inference/provenance"
import { isTerminalStatus } from "@/lib/inference/run-machine"
import { deployEntryHref } from "@/lib/registry/model-links"

export type TrackedInference = {
  jobId: number
  // 도중에 넘기기 전에 이미 끝난 앞 조각의 결과 번호. 알림 종 링크에 실어 다시 붙을 때 앞 조각을 함께 읽게 한다.
  doneResultId?: number | null
  modelId: string | number
  versionId: number
  title: string
}
type Upsert = (i: { id: string; type: JobType; status: JobStatus; title: string; href?: string }) => void

const KEY = "tracked-inference-jobs"
// 잡 상태를 읽는 간격. 브라우저는 출처당 연결 수가 제한되어 잡마다 SSE 를 열어 두지 않는다.
export const POLL_MS = 3000

function readStore(): TrackedInference[] {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]")
    return Array.isArray(v) ? v.filter((t) => t && typeof t.jobId === "number") : []
  } catch {
    return []
  }
}
function writeStore(list: TrackedInference[]) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // 저장하지 못하면 새로 고침 뒤 다시 붙지 못할 뿐이다.
  }
}

const toStatus = (s: string): JobStatus => (s === "succeeded" ? "completed" : s === "canceled" ? "canceled" : "failed")

// 상태 읽기 결과 → 알림 종에 올릴 상태. 아직 끝나지 않았거나 읽지 못했으면 null(다음 때 다시 읽는다).
// 작업이 없다는 답(404)은 실패로 끝낸다.
export function outcomeOf(r: DeployEngineResult<JobBody>): JobStatus | null {
  if (r.kind === "ok") return isTerminalStatus(r.data.status) ? toStatus(r.data.status) : null
  if (r.kind === "error" && r.status === 404) return "failed"
  return null
}

export function hrefOf(t: Pick<TrackedInference, "modelId" | "jobId" | "doneResultId">): string {
  const done = typeof t.doneResultId === "number" ? `&done=${t.doneResultId}` : ""
  return `${deployEntryHref(String(t.modelId))}?job=${t.jobId}${done}`
}

// 성공으로 끝났는데 출처가 real 이 아니면 제목에 그 말을 붙여 그냥 성공처럼 읽히지 않게 한다.
// 읽지 못해 값이 없으면 모르는 것으로 본다.
export function provenanceTitleOf(r: DeployEngineResult<JobBody>): string | null {
  return r.kind === "ok" && r.data.status === "succeeded" ? successSuffix(r.data.provenance) : null
}

const item = (t: TrackedInference, status: JobStatus, suffix: string | null = null) => ({
  id: `inference-${t.jobId}`,
  type: "inference" as const,
  status,
  title: `${t.title} · 작업 ${t.jobId}${suffix ? ` · ${suffix}` : ""}`,
  href: hrefOf(t),
})

// 큰 추론 잡을 알림 종에 올리고 몇 초마다 상태를 읽어 따라간다. 화면이 바뀌어도 provider 가 살아 있는 동안 이어진다.
// 읽는 것은 끝나지 않은 잡이 있고 탭이 보일 때만이다. 탭으로 돌아오면 바로 한 번 읽어 따라잡는다.
export function useInferenceTracker(upsert: Upsert) {
  const jobs = useRef(new Map<number, TrackedInference>())
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const ticking = useRef(false)
  const upsertRef = useRef(upsert)
  useEffect(() => {
    upsertRef.current = upsert
  })

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }, [])

  const tick = useCallback(async () => {
    if (ticking.current) return
    ticking.current = true
    try {
      for (const t of [...jobs.current.values()]) {
        const r = await getInferenceJob(t.jobId)
        const status = outcomeOf(r)
        if (status === null || !jobs.current.has(t.jobId)) continue
        jobs.current.delete(t.jobId)
        writeStore(readStore().filter((x) => x.jobId !== t.jobId))
        upsertRef.current(item(t, status, provenanceTitleOf(r)))
      }
    } finally {
      ticking.current = false
      if (jobs.current.size === 0) stop()
    }
  }, [stop])

  const start = useCallback(() => {
    if (timer.current || jobs.current.size === 0 || document.visibilityState !== "visible") return
    timer.current = setInterval(() => void tick(), POLL_MS)
  }, [tick])

  const track = useCallback(
    (t: TrackedInference) => {
      const list = readStore()
      if (!list.some((x) => x.jobId === t.jobId)) writeStore([...list, t])
      upsertRef.current(item(t, "running"))
      jobs.current.set(t.jobId, t)
      start()
    },
    [start],
  )

  // 새로 고침 뒤에도 따라가던 잡에 다시 붙는다. 탭이 숨으면 멈추고, 보이면 바로 한 번 읽고 이어 간다.
  useEffect(() => {
    const map = jobs.current
    for (const t of readStore()) {
      upsertRef.current(item(t, "running"))
      map.set(t.jobId, t)
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void tick()
        start()
      } else {
        stop()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (map.size > 0 && document.visibilityState === "visible") void tick()
    start()
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      stop()
      map.clear()
    }
  }, [tick, start, stop])

  return track
}
