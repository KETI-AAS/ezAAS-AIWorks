"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { stateOfVersion, type VersionRead } from "@/lib/admin/admin-rows"
import { readVersions } from "@/lib/admin/version-reads"
import { getModelVersion, type ModelVersionStatus } from "@/lib/de/client"

const REFRESH_MS = 5000

// 관리 화면 표의 모델마다 마지막 버전의 올리기 판정을 엔진에서 읽는다. 검사 중 · 못 읽은 판만 5초마다 다시 읽는다.
// decided: 「확인 필요」 칸이 승인 · 거절 뒤 새로 읽은 모델 판 — 결정이 있으면 그것을 쓴다(표가 다음 읽기를 기다리지 않는다).
export function useAdminVersions(ids: readonly number[], decided: Readonly<Record<number, ModelVersionStatus>>) {
  const [reads, setReads] = useState<Record<number, VersionRead>>({})
  const readsRef = useRef(reads)
  readsRef.current = reads
  const alive = useRef(true)
  const key = ids.join(",")

  const read = useCallback(async (targets: readonly number[]) => {
    await readVersions(targets, getModelVersion, (id, r) => {
      if (alive.current) setReads((cur) => ({ ...cur, [id]: r }))
    })
  }, [])

  useEffect(() => {
    alive.current = true
    const all = key ? key.split(",").map(Number) : []
    void read(all)
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return
      const again = all.filter((id) => ["checking", "unreadable"].includes(stateOfVersion(readsRef.current[id]).key))
      if (again.length > 0) void read(again)
    }, REFRESH_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [key, read])

  const merged = useMemo(() => {
    const out: Record<number, VersionRead> = { ...reads }
    for (const [id, view] of Object.entries(decided)) if (view.review) out[Number(id)] = { kind: "ok", view }
    return out
  }, [reads, decided])

  const reread = useCallback((id: number) => read([id]), [read])
  return { reads: merged, reread }
}
