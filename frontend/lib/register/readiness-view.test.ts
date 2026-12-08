import { expect, test } from "vitest"

import type { Readiness } from "@/lib/de/client"

import { readinessLabel } from "@/lib/inference/readiness-label"

import { readinessView } from "./readiness-view"

const readiness: Readiness = {
  state: "risk",
  missing: [{ what: "input_names", fill: "screen" }],
  conflicts: { ai_framework: { aas: "a", file: "b", chosen: "file" } },
}
const ver = (provenance: string | null | undefined, r: Readiness | null, scan: string | null = "clean") => ({
  prepare: { job_id: 1, status: "succeeded", error: null, provenance, scan_verdict: scan },
  readiness: r,
})

test("출처가 real 일 때만 판정이고, 아니면 판정 아님이며 상태 · 까닭을 싣지 않는다", () => {
  for (const p of ["simulated", "unknown", null, undefined, "weird"]) {
    const v = readinessView(ver(p, { ...readiness, state: "ready" }))
    expect(v.judged).toBe(false)
    expect(v.state).toBeNull()
    expect(v.stateLabel).toMatch(/^판정 아님 — 출처: (예시|없음)$/)
    expect(v.reasons).toEqual([])
  }
  expect(readinessView(ver("real", null)).judged).toBe(false)
  expect(readinessView(null).judged).toBe(false)

  const real = readinessView(ver("real", readiness))
  expect(real).toMatchObject({ judged: true, state: "risk", stateLabel: "엇갈림이 있음", provenanceText: "출처: 실제 모델" })
  expect(real.reasons).toEqual([{ what: "input_names", fill: "screen", fillText: "화면에서 받음" }])
  expect(real.conflicts).toEqual([{ field: "ai_framework", text: "AAS 신고값과 파일 실측이 다르다 — AAS: a · 파일: b · 채택: 파일." }])
  expect(real.scanText).toBe("알려진 위험 요소가 보이지 않음 — 안전 보증 아님")
})

test("기준 답 없이 지난 판은 「확인됨」 이라 하지 않는다 — 출처가 real 이어도", () => {
  const v = readinessView(ver("real", { state: "ready", missing: [], conflicts: {}, answer_check: "answers_not_compared" }))
  expect(v).toMatchObject({ judged: true, state: "ready", stateLabel: "추론 가능(답 대조 안 함)", answersNotCompared: true })
  expect(readinessView(ver("real", { state: "ready", missing: [], conflicts: {} })).stateLabel).toBe("확인됨")
  expect(readinessView(ver("real", { ...readiness, answer_check: "answers_not_compared" })).stateLabel).toBe("엇갈림이 있음")
  expect(readinessLabel({ loaded: true, ready: true, storeStatus: null, answersNotCompared: true }).text).toBe("추론 가능(답 대조 안 함)")
  expect(readinessLabel({ loaded: true, ready: false, storeStatus: null, answersNotCompared: true }).text).toBe("추론 준비 안 됨")
})
