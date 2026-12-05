import { afterEach, expect, test, vi } from "vitest"

import { newRequestKey } from "./request-key"

afterEach(() => vi.unstubAllGlobals())

test("보안 문맥이면 crypto.randomUUID 값을 그대로 쓴다", () => {
  vi.stubGlobal("crypto", { randomUUID: () => "00000000-0000-4000-8000-000000000001" })
  expect(newRequestKey()).toBe("00000000-0000-4000-8000-000000000001")
})

test("crypto.randomUUID 가 없어도 던지지 않고, 엔진 규칙(1 ~ 200자) 안의 서로 다른 키를 만든다", () => {
  vi.stubGlobal("crypto", {})
  const keys = Array.from({ length: 100 }, () => newRequestKey())
  for (const k of keys) {
    expect(k).toMatch(/^k-[0-9a-z]+-[0-9a-z]*$/)
    expect(k.length).toBeLessThanOrEqual(200)
  }
  expect(new Set(keys).size).toBe(keys.length)
})
