import { expect, test } from "vitest"

import type { BackgroundJob } from "@/lib/background-jobs"
import { leavePrompt, navigatePrompt, pathOf, shouldGuardClick, type ClickFacts } from "@/lib/jobs/leave-guard"

const job = (o: Partial<BackgroundJob>): BackgroundJob => ({ id: "train-1", type: "training", status: "running", title: "학습", updatedAt: 1, ...o })
const click = (o: Partial<ClickFacts>): ClickFacts => ({
  href: "http://x.test/models", current: "http://x.test/", button: 0, modified: false, target: "", download: false, skip: false, ...o,
})

test("떠나기 경고는 진행 중인 일이 있을 때만 나오고, 글에 개수가 들어간다", () => {
  expect(leavePrompt([])).toBeNull()
  expect(leavePrompt([job({ status: "completed" }), job({ id: "b", status: "failed" })])).toBeNull()
  const one = leavePrompt([job({}), job({ id: "b", status: "completed" })])
  expect(one).toMatchObject({ count: 1, severe: false })
  expect(one?.message).toBe("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
  expect(leavePrompt([job({}), job({ id: "b" })])?.message).toContain("2 개")
})

test("올리는 중(끊김 칸이 켜진 일)이 섞이면 「끊깁니다」 로 더 세게 쓴다", () => {
  const p = leavePrompt([job({}), job({ id: "u", type: "upload", breaksOnLeave: true })])
  expect(p?.severe).toBe(true)
  expect(p?.message).toBe("올리는 중인 일 1 개 — 이동하면 끊깁니다. 그래도 이동할까요?")
})

test("앱 안에서 다른 화면으로 가는 왼쪽 눌림만 가로챈다", () => {
  expect(shouldGuardClick(click({}))).toBe(true)
  expect(shouldGuardClick(click({ href: "http://x.test/models?a=1#top" }))).toBe(true)
  expect(shouldGuardClick(click({ target: "_blank" }))).toBe(false)
  expect(shouldGuardClick(click({ modified: true }))).toBe(false)
  expect(shouldGuardClick(click({ button: 1 }))).toBe(false)
  expect(shouldGuardClick(click({ download: true }))).toBe(false)
  expect(shouldGuardClick(click({ skip: true }))).toBe(false)
})

test("같은 화면의 쪽 · 검색 이동, 다른 출처, 깨진 주소는 가로채지 않는다", () => {
  expect(shouldGuardClick(click({ current: "http://x.test/models", href: "http://x.test/models#a" }))).toBe(false)
  expect(shouldGuardClick(click({ current: "http://x.test/models", href: "http://x.test/models?x=1" }))).toBe(false)
  expect(shouldGuardClick(click({ href: "http://other.test/models" }))).toBe(false)
  expect(shouldGuardClick(click({ href: "not a url" }))).toBe(false)
  expect(pathOf("http://x.test/models/3?job=1#r")).toBe("/models/3?job=1#r")
})

test("앱 안 이동 대화: 새로고침이 끊는 일(등록 · 올리기)도 앱 안 이동에는 보통 글 — 이동하면 다음 걸음이 안 나가는 일이 섞일 때만 사실대로 세게 쓴다", () => {
  expect(navigatePrompt([])).toBeNull()
  const reg = navigatePrompt([job({ id: "r", type: "register", breaksOnLeave: true })])
  expect(reg).toMatchObject({ severe: false, count: 1 })
  expect(reg?.message).toBe("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
  const up = navigatePrompt([job({}), job({ id: "u", type: "upload", breaksOnLeave: true, stopsOnNavigate: true })])
  expect(up).toMatchObject({ severe: true, count: 2, title: "이동하면 추론은 다시 실행해야 합니다" })
  expect(up?.message).toBe("올리는 중인 일 1 개 — 이동하면 올리기까지만 끝나고 추론은 다시 실행해야 합니다. 그래도 이동할까요?")
  // 새로고침 · 탭 닫기 경고(leavePrompt 가 null 이 아닌 것)는 이 둘 모두에 그대로 켜진다
  expect(leavePrompt([job({ id: "r", type: "register", breaksOnLeave: true })])).not.toBeNull()
})
