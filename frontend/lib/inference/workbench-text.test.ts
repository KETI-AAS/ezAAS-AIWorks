import { expect, test } from "vitest"

import type { ContractResult } from "./contract"
import { contractSourceLine, csvMissingReason, servingOffText } from "./workbench-text"

test("CSV 필수 칸: 없으면 null · 있으면 칸 이름을 말한다 · 많으면 다섯 칸까지", () => {
  expect(csvMissingReason([])).toBeNull()
  expect(csvMissingReason(["numeric__sap_speed"])).toBe("올린 CSV 에 필수 칸이 없어 추론할 수 없습니다 — 없는 칸: numeric__sap_speed")
  const many = csvMissingReason(["a", "b", "c", "d", "e", "f", "g"])
  expect(many).toContain("a, b, c, d, e")
  expect(many).toContain("외 2칸")
  expect(many).not.toContain("f,")
})

const blocked = (source: "aas" | "engine"): ContractResult => ({ ok: false, source, problems: [] })
const okEngine: ContractResult = {
  ok: true,
  notes: [],
  contract: { source: "engine", provenance: "real", versionId: 6, answerShape: null, problemType: null, inputs: [], outputs: [] },
}

test("출처 줄: 엔진 명세를 못 쓰는 판은 줄이 없다 · 엔진 명세 판은 버전 · 출처 · AAS 견본은 개발 시드", () => {
  expect(contractSourceLine(blocked("engine"))).toBeNull()
  expect(contractSourceLine(blocked("aas"))).toBe("입력 정보 출처: 개발 시드(AAS 파일)")
  expect(contractSourceLine(okEngine)).toBe("입력 정보 출처: AI 엔진 서빙 명세 · 버전 6 · 출처 실제 모델")
  const seed: ContractResult = { ...okEngine, contract: { ...(okEngine as Extract<ContractResult, { ok: true }>).contract, source: "aas", provenance: null, versionId: null } }
  // 엔진 날값(real · simulated)이 아니라 낱말 표를 거친다.
  const other = (provenance: string | null): ContractResult => ({ ...okEngine, contract: { ...(okEngine as Extract<ContractResult, { ok: true }>).contract, provenance } })
  expect(contractSourceLine(other("simulated"))).toBe("입력 정보 출처: AI 엔진 서빙 명세 · 버전 6 · 출처 예시")
  expect(contractSourceLine(other(null))).toBe("입력 정보 출처: AI 엔진 서빙 명세 · 버전 6 · 출처 모름")
  expect(contractSourceLine(seed)).toBe("입력 정보 출처: 개발 시드(AAS 파일)")
})

test("꺼진 모델 글: 추론할 수 없는 판에는 「누르면 켜집니다」 가 없다", () => {
  expect(servingOffText(true)).toContain("누르면 켜집니다")
  expect(servingOffText(false)).toBe("모델이 꺼져 있습니다")
})
