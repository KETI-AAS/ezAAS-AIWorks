"use client"

import { useEffect, useMemo, useState } from "react"

export type Readiness = { ready: boolean; reason: string | null }
type Table = Record<string, Readiness>

// 한 번 불러온 답을 모든 호출이 나눠 쓴다. 실패하면 비워 두어 다음 화면에서 다시 시도한다.
let pending: Promise<Table | null> | null = null

function load(): Promise<Table | null> {
  if (!pending) {
    pending = fetch("/api/inference-readiness", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null
        const body = (await res.json()) as { models?: Table }
        return body.models && typeof body.models === "object" ? body.models : null
      })
      .catch(() => null)
      .then((table) => {
        if (!table) pending = null
        return table
      })
  }
  return pending
}

export function useInferenceReadiness() {
  const [table, setTable] = useState<Table | null>(null)

  useEffect(() => {
    let alive = true
    load().then((t) => {
      if (alive && t) setTable(t)
    })
    return () => {
      alive = false
    }
  }, [])

  return useMemo(
    () => ({
      loaded: table !== null,
      readinessOf(id: string): Readiness {
        return table?.[id] ?? { ready: false, reason: null }
      },
    }),
    [table],
  )
}
