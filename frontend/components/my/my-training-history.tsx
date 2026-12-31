"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { MyTrainingList, type MyTrainError } from "@/components/my/my-training-list"
import type { MyTrainPage, MyTrainRow } from "@/lib/jobs/my-training"

const NO_SERVER: MyTrainError = { code: "my.screen_unreachable", message: "화면 서버에 연결하지 못했습니다." }
/** 진행 중인 줄이 있을 때만 다시 읽는 간격. */
export const HISTORY_REFRESH_MS = 5000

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

/** 새로 읽은 줄을 jobId 로 합친다. 「더 보기」 로 받은 줄은 남고, 순서는 새것(번호 큰 것)부터다. */
export function mergeRows(old: MyTrainRow[], fresh: MyTrainRow[]): MyTrainRow[] {
  const byId = new Map(old.map((r) => [r.jobId, r]))
  for (const r of fresh) byId.set(r.jobId, r)
  return [...byId.values()].sort((a, b) => b.jobId - a.jobId)
}

export function MyTrainingHistory() {
  const [rows, setRows] = useState<MyTrainRow[] | null>(null)
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<MyTrainError | null>(null)
  const ctl = useRef<AbortController | null>(null)
  const rowsRef = useRef<MyTrainRow[]>([])
  rowsRef.current = rows ?? []

  // before 가 null 이면 첫 쪽. 「더 보기」 가 실패해도 받은 줄은 남긴다.
  const load = useCallback(async (before: string | null) => {
    ctl.current?.abort()
    const mine = (ctl.current = new AbortController())
    setLoading(true)
    setError(null)
    const r = await fetchMyTraining(before, mine.signal)
    if (mine.signal.aborted) return
    if ("page" in r) {
      setRows((prev) => (before ? mergeRows(prev ?? [], r.page.items) : r.page.items))
      setNextBefore(r.page.next_before)
    } else setError(r.error)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load(null)
    return () => ctl.current?.abort()
  }, [load])

  // 진행 중인 줄이 있는 동안만 조용히 다시 읽는다: 「불러오는 중」 · 오류 칸 · 「더 보기」 자리는 건드리지 않고, 못 읽으면 있던 줄을 둔다.
  // 진행 중인 줄이 뒤쪽에 있으면 그 줄이 나올 때까지 쪽을 이어 읽는다.
  const running = !!rows?.some((r) => r.status === "running")
  useEffect(() => {
    if (!running) return
    const quiet = new AbortController()
    let busy = false
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return
      busy = true
      const left = new Set(rowsRef.current.filter((r) => r.status === "running").map((r) => r.jobId))
      let before: string | null = null
      do {
        const r = await fetchMyTraining(before, quiet.signal)
        if (quiet.signal.aborted || !("page" in r)) break
        const items = r.page.items
        setRows((prev) => mergeRows(prev ?? [], items))
        for (const item of items) left.delete(item.jobId)
        const oldest = Math.min(...items.map((i) => i.jobId))
        // 찾는 줄이 이 쪽보다 새것이면(목록에서 사라짐) 더 뒤를 읽어도 없다.
        before = [...left].some((id) => id < oldest) ? r.page.next_before : null
      } while (before)
      busy = false
    }
    const timer = setInterval(() => void refresh(), HISTORY_REFRESH_MS)
    return () => {
      clearInterval(timer)
      quiet.abort()
    }
  }, [running])

  return (
    <MyTrainingList rows={rows} nextBefore={nextBefore} loading={loading} error={error} onMore={() => void load(nextBefore)} onRetry={() => void load(rows ? nextBefore : null)} />
  )
}
