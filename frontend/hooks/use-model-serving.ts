"use client"

import { useCallback, useEffect, useState } from "react"

import { getModelVersion, modelEventsUrl, sleepModel, type ModelVersionStatus } from "@/lib/de/client"
import { appendStep, type WakeStep } from "@/lib/inference/wake-steps"

export type Serving = ModelVersionStatus["serving"]

// 끝이 없는 스트림이라 on · off · failed 에 닿으면 닫는다.
const SETTLED = new Set(["on", "off", "failed"])
const CHANGING = new Set(["waking", "sleeping"])

export function useModelServing(versionId: number | null) {
  const [serving, setServing] = useState<Serving | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // 상태 바뀜을 시각과 함께 쌓은 기록. 처음 읽기가 첫 줄이고, SSE 는 놓친 것을 다시 주지 않는다.
  const [wakeSteps, setWakeSteps] = useState<readonly WakeStep[]>([])

  const refresh = useCallback(async () => {
    if (versionId === null) return
    const r = await getModelVersion(versionId)
    if (r.kind === "ok") {
      setServing(r.data.serving)
      setWakeSteps((prev) => appendStep(prev, r.data.serving))
      setLoadError(null)
    } else {
      setLoadError(r.message)
    }
  }, [versionId])

  useEffect(() => {
    // 버전이 바뀌면 앞 모델의 기록을 비운다.
    setWakeSteps([])
    void refresh()
  }, [refresh])

  const changing = serving !== null && CHANGING.has(serving.state)
  useEffect(() => {
    if (versionId === null || !changing) return
    const es = new EventSource(modelEventsUrl(versionId))
    es.addEventListener("state", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent<string>).data) as Partial<Serving>
        if (typeof d.state !== "string") return
        setServing((prev) => ({
          state: d.state as string,
          desired_state: d.desired_state ?? prev?.desired_state ?? "",
          changed_at: d.changed_at ?? null,
          error_code: d.error_code ?? null,
        }))
        setWakeSteps((prev) => appendStep(prev, { state: d.state as string, changed_at: d.changed_at, error_code: d.error_code }))
        if (SETTLED.has(d.state)) es.close()
      } catch {
        // 깨진 조각은 무시한다. 다음 알림이나 새로 읽기가 바로잡는다.
      }
    })
    return () => es.close()
  }, [versionId, changing])

  const sleep = useCallback(async () => {
    if (versionId === null) return null
    const r = await sleepModel(versionId)
    await refresh()
    return r
  }, [versionId, refresh])

  return { serving, loadError, wakeSteps, refresh, sleep }
}
