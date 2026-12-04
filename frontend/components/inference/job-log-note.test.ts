import { expect, test } from "vitest"

import { jobLogNote } from "@/components/inference/job-log-note"

test("scope 가 request_tagged 면 이 요청의 줄만 보인다는 안내를, all 이면 학습과 같은 글을 고른다", () => {
  const tagged = jobLogNote("request_tagged", 7, "live")
  expect(tagged.scope).toContain("이 요청의 줄만 보입니다")
  expect(tagged.scope).toContain("모델 프로그램이 따로 찍은 글은 여기 나오지 않습니다")
  expect(tagged.none).toBeNull()
  expect(jobLogNote("all", 7, "live").scope).toBe("프로그램이 찍은 줄 그대로입니다.")
  // 아직 모르거나 처음 보는 scope 는 안내 줄을 만들지 않는다.
  expect(jobLogNote(null, 7, "loading").scope).toBeNull()
  expect(jobLogNote("later_kind", 7, "live").scope).toBeNull()
})

test("잡 번호가 없으면(바로 끝난 추론) 기록 줄이 없다는 한 줄만 고르고 scope 안내는 없다", () => {
  const n = jobLogNote("request_tagged", null, "idle")
  expect(n.none).toBe("바로 끝난 추론이라 기록 줄이 없습니다. 기록 줄은 큰 추론으로 넘어간 요청에만 남습니다.")
  expect(n.scope).toBeNull()
})

test("빈 칸 글은 상태로 고른다 — 끝남 · 보존 지남 · 읽는 중", () => {
  expect(jobLogNote("request_tagged", 7, "done").empty).toBe("이 요청에 남은 줄이 없습니다.")
  expect(jobLogNote("request_tagged", 7, "expired").empty).toBe("보존 기간이 지나 줄이 지워졌습니다.")
  expect(jobLogNote("request_tagged", 7, "loading").empty).toBe("기록 줄을 읽는 중입니다.")
})
