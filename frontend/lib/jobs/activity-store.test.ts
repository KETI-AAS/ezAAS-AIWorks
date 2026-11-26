import { expect, test } from "vitest"

import type { BackgroundJob } from "@/lib/background-jobs"
import { formatElapsed } from "@/lib/background-jobs"
import { leavePrompt } from "@/lib/jobs/leave-guard"
import type { JobListItem } from "@/lib/de/client"
import {
  ACTIVITY_KEY,
  DEFAULT_POLL,
  chipSummary,
  mergeEngineItems,
  parseSaved,
  pollDelay,
  readSaved,
  shouldNotifySettle,
  vanishedEngineJobs,
  writeSaved,
} from "@/lib/jobs/activity-store"

const item = (o: Partial<JobListItem>): JobListItem => ({
  job_id: 1, kind: "train", status: "running", processed: null, total: null, cancel_requested: false, error: null,
  created_at: "2026-11-26T10:00:00Z", started_at: null, finished_at: null, queue_position: null, user_id: 1, ai_model_version_id: 3,
  ...o,
})
const job = (o: Partial<BackgroundJob>): BackgroundJob => ({ id: "train-1", type: "training", status: "running", title: "학습", updatedAt: 1000, ...o })

test("합치기: 같은 잡은 하나, 끝난 쪽이 이기고, 종류가 다르면 번호가 같아도 둘이며, 만든 때가 새로운 순", () => {
  const active = [item({ job_id: 5, status: "running" }), item({ job_id: 5, kind: "prep", status: "running", created_at: "2026-11-26T09:00:00Z" })]
  const recent = [item({ job_id: 5, status: "succeeded" }), item({ job_id: 6, created_at: "2026-11-26T11:00:00Z", status: "succeeded" })]
  const out = mergeEngineItems(active, recent)
  expect(out.map((i) => `${i.kind}-${i.job_id}-${i.status}`)).toEqual(["train-6-succeeded", "train-5-succeeded", "prep-5-running"])
})

test("끝 알림은 진행 중으로 알던 일이 끝났을 때만 낸다(처음 보는 끝난 줄 · 끝난 뒤 끝남 · 계속 진행은 안 냄)", () => {
  expect(shouldNotifySettle("running", "completed")).toBe(true)
  expect(shouldNotifySettle("running", "failed")).toBe(true)
  expect(shouldNotifySettle("running", "interrupted")).toBe(true)
  expect(shouldNotifySettle(undefined, "completed")).toBe(false)
  expect(shouldNotifySettle("completed", "failed")).toBe(false)
  expect(shouldNotifySettle("running", "running")).toBe(false)
})

test("읽는 간격: 진행 중이면 짧게 · 아니면 길게, 시험은 짧은 값을 넘겨 쓴다", () => {
  expect(pollDelay(true)).toBe(DEFAULT_POLL.active)
  expect(pollDelay(false)).toBe(DEFAULT_POLL.idle)
  expect(DEFAULT_POLL.active).toBeLessThan(DEFAULT_POLL.idle)
  expect(pollDelay(true, { active: 50, idle: 70 })).toBe(50)
})

test("칩 셈: 진행 중이 없으면 없음, 하나면 이름 · 경과, 여럿이면 개수 — 끝난 일은 세지 않는다", () => {
  expect(chipSummary([], 5000)).toBeNull()
  expect(chipSummary([job({ status: "completed" })], 5000)).toBeNull()
  expect(chipSummary([job({ startedAt: 1000 })], 57_000)).toEqual({ count: 1, text: "학습 중 · 56초" })
  expect(chipSummary([job({}), job({ id: "x", status: "failed" })], 61_000)?.count).toBe(1)
  expect(chipSummary([job({}), job({ id: "inference-2", type: "inference" }), job({ id: "p", status: "completed" })], 2000)).toEqual({ count: 2, text: "진행 중 2" })
})

test("경과 글: 초 · 분 초 · 시간 분", () => {
  expect(formatElapsed(56_400)).toBe("56초")
  expect(formatElapsed(192_000)).toBe("3분 12초")
  expect(formatElapsed(3_720_000)).toBe("1시간 2분")
  expect(formatElapsed(-5)).toBe("0초")
})

test("저장본 읽기: 없음 · 깨진 글 · 모르는 꼴은 null, 깨진 줄만 버리고 나머지는 살린다", () => {
  expect(parseSaved(null)).toBeNull()
  expect(parseSaved("")).toBeNull()
  expect(parseSaved("{깨짐")).toBeNull()
  expect(parseSaved('"x"')).toBeNull()
  expect(parseSaved('{"jobs":"x"}')).toBeNull()
  const text = JSON.stringify({
    unread: 2,
    jobs: [job({ href: "/training/runs/1", startedAt: 900, breaksOnLeave: true }), { id: 3 }, job({ id: "b", type: "weird" as never }), job({ id: "c", href: "https://evil.example" })],
  })
  const got = parseSaved(text)
  expect(got?.unread).toBe(2)
  expect(got?.jobs.map((j) => j.id)).toEqual(["train-1", "c"])
  expect(got?.jobs[0]).toMatchObject({ href: "/training/runs/1", startedAt: 900, breaksOnLeave: true })
  expect(got?.jobs[1].href).toBeUndefined()
})

test("저장 · 복원: 쓴 것을 그대로 읽고, 길이는 잘린다", () => {
  const box = new Map<string, string>()
  const storage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }
  const many = Array.from({ length: 40 }, (_, i) => job({ id: `train-${i}` }))
  writeSaved({ jobs: many, unread: 3 }, storage)
  expect(box.has(ACTIVITY_KEY)).toBe(true)
  const back = readSaved(storage)
  expect(back?.jobs).toHaveLength(30)
  expect(back?.unread).toBe(3)
})

test("저장소가 막혀도(읽기 · 쓰기 오류 · 저장소 없음) 던지지 않고 빈 값으로 간다", () => {
  const broken = {
    getItem: () => {
      throw new Error("blocked")
    },
    setItem: () => {
      throw new Error("quota")
    },
  }
  expect(readSaved(broken)).toBeNull()
  expect(() => writeSaved({ jobs: [job({})], unread: 0 }, broken)).not.toThrow()
  expect(readSaved(null)).toBeNull()
  expect(() => writeSaved({ jobs: [], unread: 0 }, null)).not.toThrow()
})

test("엔진 몫 진행 중 일이 두 읽기 어디에도 없으면 목록에서 벗긴다 — 칩 0 · 떠나기 경고 없음(알림 줄은 만들지 않는다)", () => {
  const only = [job({ id: "train-1" })]
  const gone = vanishedEngineJobs(only, new Set(["train-1"]), [], [])
  expect(gone).toEqual(["train-1"])
  const left = only.filter((j) => !gone.includes(j.id))
  expect(chipSummary(left, 5000)).toBeNull()
  expect(leavePrompt(left)).toBeNull()
  // 아직 진행 중인 줄 · 추적기 몫(엔진 몫이 아님) · 이미 끝난 줄 · 최근 끝난 쪽에 있는 줄(끝 알림은 정상 길)은 건드리지 않는다
  const jobs = [job({ id: "train-2" }), job({ id: "inference-9", type: "inference" }), job({ id: "train-3", status: "completed" }), job({ id: "train-4" })]
  const owned = new Set(["train-2", "train-3", "train-4"])
  expect(vanishedEngineJobs(jobs, owned, [item({ job_id: 2 })], [item({ job_id: 4, status: "succeeded" })])).toEqual([])
})

test("진행 중 읽기(또는 최근 읽기)가 실패했으면 아무것도 바꾸지 않는다", () => {
  const jobs = [job({ id: "train-1" })]
  const owned = new Set(["train-1"])
  expect(vanishedEngineJobs(jobs, owned, null, [])).toEqual([])
  expect(vanishedEngineJobs(jobs, owned, [], null)).toEqual([])
  expect(vanishedEngineJobs(jobs, owned, null, null)).toEqual([])
})

test("저장본 읽기: 등록 행 없는 판의 작업 표시(unregistered)는 true 일 때만 살린다", () => {
  const text = JSON.stringify({ unread: 0, jobs: [job({ id: "inference-1", type: "inference", unregistered: true } as never), job({ id: "inference-2", type: "inference", unregistered: "yes" } as never)] })
  const got = parseSaved(text)
  expect(got?.jobs[0].unregistered).toBe(true)
  expect(got?.jobs[1].unregistered).toBeUndefined()
})
