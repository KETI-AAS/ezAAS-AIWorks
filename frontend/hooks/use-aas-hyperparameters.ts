"use client"

import { useEffect, useState } from "react"

import type { AasHyperparameters } from "@/lib/training/aas-hyperparameters"

export type AasHyperparametersState = { kind: "idle" } | { kind: "loading" } | { kind: "done"; versionId: number; value: AasHyperparameters }

const FAILED = "모델 AAS 학습 설정을 불러오지 못해 엔진 기본값으로 채웠습니다."
// 설정 칸은 이 답을 기다렸다 채운다. 등록 서비스가 답하지 않아도 칸이 비어 있지 않게 이만큼 뒤에는 엔진 기본값으로 간다.
export const AAS_HP_TIMEOUT_MS = 8000

function parse(body: unknown, versionId: number): AasHyperparameters | null {
  if (typeof body !== "object" || body === null) return null
  const b = body as Record<string, unknown>
  if (b.ai_model_version_id !== versionId) return null
  if (b.kind === "none" && typeof b.reason === "string") return { kind: "none", reason: b.reason }
  if (b.kind !== "found" || typeof b.from !== "string" || typeof b.values !== "object" || b.values === null) return null
  const values = Object.fromEntries(Object.entries(b.values as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"))
  const skipped = typeof b.skipped === "number" && Number.isInteger(b.skipped) && b.skipped >= 0 ? b.skipped : 0
  return { kind: "found", values, from: b.from, skipped }
}

// 판 번호가 바뀌면 다시 읽는다. 늦게 온 앞 판의 응답 · 다른 판 번호의 응답은 버린다(useTrainContract 와 같다).
export function useAasHyperparameters(versionId: number | null): AasHyperparametersState {
  const [state, setState] = useState<AasHyperparametersState>({ kind: "idle" })
  useEffect(() => {
    if (versionId === null) {
      setState({ kind: "idle" })
      return
    }
    let alive = true
    setState({ kind: "loading" })
    const done = (value: AasHyperparameters) => {
      if (alive) setState({ kind: "done", versionId, value })
    }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), AAS_HP_TIMEOUT_MS)
    fetch(`/api/aas-hyperparameters/${versionId}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => (res.ok ? parse(await res.json(), versionId) : null))
      .then((v) => done(v ?? { kind: "none", reason: FAILED }))
      .catch(() => done({ kind: "none", reason: FAILED }))
      .finally(() => clearTimeout(timer))
    return () => {
      alive = false
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [versionId])
  return state
}
