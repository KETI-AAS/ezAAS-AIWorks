import { expect, test } from "vitest"

import { ENFORCE_ACTOR_FILTER, jobsQueryFor } from "@/lib/jobs/actor-filter"

test("사용자 거름 자리: 지금은 거르지 않고 질의를 그대로 둔다(로그인 때 켠다) — 켜면 부른 쪽의 user_id 를 버리고 actor 하나로 맞춘다", () => {
  expect(ENFORCE_ACTOR_FILTER).toBe(false)
  expect(jobsQueryFor("?kind=prep&user_id=7&limit=20", "42")).toBe("?kind=prep&user_id=7&limit=20")
  expect(jobsQueryFor("", "42")).toBe("")
  expect(jobsQueryFor("?kind=prep&user_id=7", "42", true)).toBe("?kind=prep&user_id=42")
  expect(jobsQueryFor("", "42", true)).toBe("?user_id=42")
  expect(jobsQueryFor("?kind=prep", null, true)).toBe("?kind=prep") // actor 가 없으면 붙일 값이 없다
})
