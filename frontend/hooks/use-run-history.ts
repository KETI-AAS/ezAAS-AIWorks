"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getInputContractLimits, isNotServed, listInferenceResults, type ResultListItem } from "@/lib/deploy-engine/client"
import { NO_LIMITS, type InputLimits } from "@/lib/inference/checks"

export const HISTORY_NOT_SERVED = "AI 엔진이 아직 이력 경로를 주지 않습니다."
const PAGE = 20

// 모델 버전의 이력 목록. refreshKey 가 바뀌면(실행이 끝나면) 첫 쪽부터 다시 읽는다.
export function useRunHistory(versionId: number | null, refreshKey: string) {
  const [items, setItems] = useState<ResultListItem[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [notServed, setNotServed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(
    async (before: number | null) => {
      if (versionId === null) return
      const mine = ++seq.current
      setLoading(true)
      const r = await listInferenceResults(versionId, { limit: PAGE, before })
      if (mine !== seq.current) return
      setLoading(false)
      if (r.kind === "ok") {
        setNotServed(false)
        setError(null)
        setItems((prev) => (before === null ? r.data.items : [...prev, ...r.data.items]))
        setNextBefore(r.data.next_before ?? null)
      } else if (isNotServed(r)) {
        setNotServed(true)
        setError(null)
      } else {
        setError(r.message)
      }
    },
    [versionId],
  )

  useEffect(() => {
    void load(null)
  }, [load, refreshKey])

  const more = useCallback(() => {
    if (nextBefore !== null) void load(nextBefore)
  }, [load, nextBefore])
  const reload = useCallback(() => void load(null), [load])

  return { items, nextBefore, loading, notServed, error, more, reload }
}

// 크기 상한. DeployEngine 이 입력 계약에 실어 줄 때만 값이 있고, 없는 것은 null 이다(화면은 없는 상한을 지어내지 않는다).
// 칸은 여기서 가져오지 않는다.
const limitOf = (v: unknown): number | null => (typeof v === "number" && v > 0 ? v : null)

export function useInputLimits(versionId: number | null): InputLimits {
  const [limits, setLimits] = useState<InputLimits>(NO_LIMITS)
  useEffect(() => {
    if (versionId === null) return
    let live = true
    void getInputContractLimits(versionId).then((r) => {
      if (!live || r.kind !== "ok") return
      const l = r.data.limits
      setLimits({
        onlineTable: limitOf(l?.online_max_table_bytes),
        jobInput: limitOf(l?.job_max_input_bytes),
        onlineFile: limitOf(l?.online_max_file_bytes),
        jobFile: limitOf(l?.job_max_file_bytes),
      })
    })
    return () => {
      live = false
    }
  }, [versionId])
  return limits
}
