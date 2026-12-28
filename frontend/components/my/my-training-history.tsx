"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { MyTrainingList, type MyTrainError } from "@/components/my/my-training-list"
import type { MyTrainPage, MyTrainRow } from "@/lib/jobs/my-training"

const NO_SERVER: MyTrainError = { code: "my.screen_unreachable", message: "화면 서버에 연결하지 못했습니다." }

export async function fetchMyTraining(before: string | null, signal?: AbortSignal): Promise<{ page: MyTrainPage } | { error: MyTrainError }> {
  try {
    const res = await fetch(`/api/my/training-runs${before ? `?before=${encodeURIComponent(before)}` : ""}`, { cache: "no-store", signal })
    const body = await res.json()
    if (res.ok && Array.isArray(body?.items)) return { page: body as MyTrainPage }
    const e = body?.error
    return { error: typeof e?.code === "string" && typeof e?.message === "string" ? { code: e.code, message: e.message } : NO_SERVER }
  } catch {
    return { error: NO_SERVER }
  }
}

export function MyTrainingHistory() {
  const [rows, setRows] = useState<MyTrainRow[] | null>(null)
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<MyTrainError | null>(null)
  const ctl = useRef<AbortController | null>(null)

  // before 가 null 이면 첫 쪽. 「더 보기」 가 실패해도 받은 줄은 남긴다.
  const load = useCallback(async (before: string | null) => {
    ctl.current?.abort()
    const mine = (ctl.current = new AbortController())
    setLoading(true)
    setError(null)
    const r = await fetchMyTraining(before, mine.signal)
    if (mine.signal.aborted) return
    if ("page" in r) {
      setRows((prev) => (before ? [...(prev ?? []), ...r.page.items] : r.page.items))
      setNextBefore(r.page.next_before)
    } else setError(r.error)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load(null)
    return () => ctl.current?.abort()
  }, [load])

  return <MyTrainingList rows={rows} nextBefore={nextBefore} loading={loading} error={error} onMore={() => void load(nextBefore)} onRetry={() => void load(rows ? nextBefore : null)} />
}
