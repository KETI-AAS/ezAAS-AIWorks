"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { isNotServed, listJobs } from "@/lib/de/client"
import { ENGINE_JOBS_LIMIT, toEngineJobInput, type EngineJobInput } from "@/lib/jobs/engine-jobs"

// 엔진 잡 목록을 읽는 간격. 관리 화면의 작업 큐와 같다.
export const ENGINE_JOBS_POLL_MS = 5000

// 알림 종이 엔진 잡 목록(중계 /api/admin/jobs)을 주기로 읽어 올리기 검사 · 학습 · 추론 잡을 함께 올린다.
// known(id) 는 종이 이미 알고 있는 잡인지 — 알던 잡은 끝난 지 오래돼도 남긴다.
// 읽는 것은 탭이 보일 때만이다. 탭으로 돌아오면 바로 한 번 읽는다.
// 읽지 못하면 error 에 한 줄 까닭을 두고(종이 보인다), 옛 항목은 그대로 둔다. 목록 경로가 아직 없으면 조용히 쉰다.
export function useEngineJobs(upsert: (input: EngineJobInput) => void, known: (id: string) => boolean) {
  const [error, setError] = useState<string | null>(null)
  const upsertRef = useRef(upsert)
  const knownRef = useRef(known)
  const reading = useRef(false)
  useEffect(() => {
    upsertRef.current = upsert
    knownRef.current = known
  })

  const read = useCallback(async () => {
    if (reading.current) return
    reading.current = true
    try {
      const r = await listJobs({ limit: ENGINE_JOBS_LIMIT })
      if (r.kind === "ok") {
        setError(null)
        const now = Date.now()
        // 오래된 것부터 올려 가장 새 잡이 종 맨 위에 놓이게 한다(upsert 는 앞에 끼운다).
        for (const item of [...r.data.items].reverse()) {
          const input = toEngineJobInput(item, knownRef.current(`${item.kind}-${item.job_id}`), now)
          if (input) upsertRef.current(input)
        }
      } else if (!isNotServed(r)) {
        setError(r.kind === "wait" ? r.message : (r.deMessage ?? r.message))
      }
    } finally {
      reading.current = false
    }
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
    }
    const start = () => {
      if (timer === null && document.visibilityState === "visible") timer = setInterval(() => void read(), ENGINE_JOBS_POLL_MS)
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void read()
        start()
      } else {
        stop()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (document.visibilityState === "visible") void read()
    start()
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      stop()
    }
  }, [read])

  return { error }
}
