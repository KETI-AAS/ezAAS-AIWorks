import { expect, test } from "vitest"

import { registeredVersionsFromBody, registrationOf, UNKNOWN_REGISTERED } from "./registered-versions"

const item = (v: number) => ({ ai_model_version_id: v, name: `m${v}` })

test("등록 목록 본문 → 번호 모음: 목록이 상한 아래면 완전하다", () => {
  const reg = registeredVersionsFromBody({ items: [item(3), item(5)] }, 200)
  expect(reg).toEqual({ kind: "known", has: new Set([3, 5]), complete: true })
})

test("목록이 상한만큼 왔으면 잘렸을 수 있다(complete=false)", () => {
  const reg = registeredVersionsFromBody({ items: [item(3), item(5)] }, 2)
  expect(reg).toMatchObject({ kind: "known", complete: false })
})

test("본문 꼴이 틀리면 지어내지 않고 unknown", () => {
  expect(registeredVersionsFromBody(null)).toBe(UNKNOWN_REGISTERED)
  expect(registeredVersionsFromBody({})).toBe(UNKNOWN_REGISTERED)
  expect(registeredVersionsFromBody({ items: "x" })).toBe(UNKNOWN_REGISTERED)
  expect(registeredVersionsFromBody({ items: [{ name: "a" }] })).toBe(UNKNOWN_REGISTERED)
  expect(registeredVersionsFromBody({ items: [item(0)] })).toBe(UNKNOWN_REGISTERED)
})

test("등록 행 있음 · 없음 · 모름", () => {
  const full = registeredVersionsFromBody({ items: [item(3)] }, 200)
  expect(registrationOf(full, 3)).toBe("yes")
  expect(registrationOf(full, 4)).toBe("no")
  // 목록을 읽지 못함 → 모름
  expect(registrationOf(UNKNOWN_REGISTERED, 3)).toBe("unknown")
  // 목록이 잘렸을 수 있음 → 없음을 단정하지 않는다(있으면 yes)
  const cut = registeredVersionsFromBody({ items: [item(3)] }, 1)
  expect(registrationOf(cut, 3)).toBe("yes")
  expect(registrationOf(cut, 4)).toBe("unknown")
  // 판 번호가 없거나 이상하면 모름
  expect(registrationOf(full, null)).toBe("unknown")
  expect(registrationOf(full, 0)).toBe("unknown")
  expect(registrationOf(full, 1.5)).toBe("unknown")
})
