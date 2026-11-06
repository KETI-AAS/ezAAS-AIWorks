import { expect, test } from "vitest"

import { readinessLabel } from "./readiness-label"

test("실제로 준비된 모델은 기록이 무엇이든 추론 가능", () => {
  for (const storeStatus of [null, "valid", "invalid", "validating"] as const) {
    expect(readinessLabel({ loaded: true, ready: true, storeStatus }).text).toBe("추론 가능")
  }
})

test("기록이 valid 여도 실제로 준비 안 됐으면 추론 가능이 아니다", () => {
  const r = readinessLabel({ loaded: true, ready: false, storeStatus: "valid" })
  expect(r.kind).toBe("not_ready")
  expect(r.text).toBe("추론 준비 안 됨")
  expect(readinessLabel({ loaded: false, ready: false, storeStatus: "valid" }).text).not.toBe("추론 가능")
})

test("기록의 확인 중 · 실패는 기존 문구를 유지한다", () => {
  expect(readinessLabel({ loaded: true, ready: false, storeStatus: "validating" }).text).toBe("추론 가능 여부 확인 중")
  expect(readinessLabel({ loaded: true, ready: false, storeStatus: "invalid" }).text).toBe("추론 준비 실패")
  expect(readinessLabel({ loaded: false, ready: false, storeStatus: "invalid" }).kind).toBe("store_invalid")
})

test("아직 못 불러왔으면 모름", () => {
  expect(readinessLabel({ loaded: false, ready: false, storeStatus: null }).text).toBe("추론 가능 여부 모름")
})
