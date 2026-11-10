import { expect, test } from "vitest"

import {
  canCancel,
  INITIAL,
  progressOf,
  queueWord,
  reduce,
  shownDuration,
  statusWord,
  type Action,
  type JobInfo,
  type RunState,
} from "./run-machine"

const run = (actions: Action[], from: RunState = INITIAL) => actions.reduce(reduce, from)
const rows = [{ a: 1 }]
const start: Action = { type: "start", rows, now: 1000 }
const job = (status: string, extra: Partial<JobInfo> = {}): JobInfo => ({
  id: 12,
  status,
  processed: null,
  total: null,
  error: null,
  ...extra,
})
const accepted: Action = { type: "accepted", jobId: 12, status: "queued", doneResultId: 9, donePredictions: ["d1", "d2"] }
const inJob = () => run([start, accepted])

test("시작하면 보내는 중이고 이미 돌고 있으면 무시한다", () => {
  const s = run([start])
  expect(s).toMatchObject({ phase: "sending", rows, startedAt: 1000 })
  expect(reduce(s, { type: "start", rows: [], now: 5 })).toBe(s)
  expect(reduce(inJob(), { type: "start", rows: [], now: 5 }).phase).toBe("job")
})

test("대기 신호는 waiting, 이어서 200 이면 done 이고 보낼 때 잰 시각을 남긴다", () => {
  const s = run([start, { type: "wait", notice: { code: "inference.model_waking", message: "m" } }])
  expect(s.phase).toBe("waiting")
  expect(s.wait?.code).toBe("inference.model_waking")
  const d = reduce(s, { type: "ok", resultId: 9, predictions: [{ y: 1 }], now: 4000 })
  expect(d).toMatchObject({ phase: "done", wait: null, resultId: 9, resultKind: "rows", startedAt: 1000, endedAt: 4000 })
  expect(d.predictions).toEqual([{ y: 1 }])
})

test("보내지 않았거나 이미 끝났으면 응답 동작은 무시한다", () => {
  expect(reduce(INITIAL, { type: "ok", resultId: 1, predictions: [], now: 1 })).toBe(INITIAL)
  expect(reduce(INITIAL, { type: "wait", notice: { code: "x", message: "y" } })).toBe(INITIAL)
  const d = run([start, { type: "ok", resultId: 1, predictions: [], now: 2 }])
  expect(reduce(d, { type: "fail", notice: { code: "x", message: "y" }, now: 3 })).toBe(d)
})

test("202 는 job 단계로 가고 앞 조각 번호와 답을 담는다", () => {
  const s = inJob()
  expect(s.phase).toBe("job")
  expect(s.job).toMatchObject({ id: 12, status: "queued", processed: null, total: null })
  expect(s.doneResultId).toBe(9)
  expect(s.predictions).toEqual(["d1", "d2"])
})

test("상태 변화는 시각과 함께 쌓이고, 진행 알림은 상태와 숫자만 바꾼다", () => {
  const s = run([
    { type: "step", step: { at: "t1", from: "queued", to: "running", reason: "claimed" } },
    { type: "progress", status: "running", processed: 3, total: 10 },
    { type: "progress", status: null, processed: 5, total: null },
  ], inJob())
  expect(s.steps).toEqual([{ at: "t1", from: "queued", to: "running", reason: "claimed" }])
  expect(s.job).toMatchObject({ status: "running", processed: 5, total: 10 })
  // job 이 아닐 때는 쌓지 않는다.
  expect(reduce(INITIAL, { type: "progress", status: "running", processed: 1, total: 2 })).toBe(INITIAL)
})

test("성공 상태만으로는 끝나지 않고, 결과가 오면 앞 조각 답이 먼저인 합친 답이 된다", () => {
  const settled = reduce(inJob(), { type: "settled", job: job("succeeded"), now: 5000 })
  expect(settled.phase).toBe("job")
  const d = reduce(settled, { type: "result", resultId: 10, kind: "rows", predictions: ["j1"], storageObjectId: null, now: 6000 })
  expect(d).toMatchObject({ phase: "done", resultId: 10, resultKind: "rows", endedAt: 6000 })
  expect(d.predictions).toEqual(["d1", "d2", "j1"])
  // 성공이 확인되기 전의 결과는 받지 않는다.
  expect(reduce(inJob(), { type: "result", resultId: 10, kind: "rows", predictions: [], storageObjectId: null, now: 1 }).phase).toBe("job")
})

test("파일로 낸 결과는 본문 없이 저장 객체 번호를 남기고, 본문 경로가 없으면 missing 이다", () => {
  const settled = reduce(inJob(), { type: "settled", job: job("succeeded"), now: 5000 })
  const f = reduce(settled, { type: "result", resultId: 10, kind: "file", predictions: null, storageObjectId: 77, now: 6000 })
  expect(f).toMatchObject({ phase: "done", resultKind: "file", storageObjectId: 77 })
  expect(f.predictions).toEqual(["d1", "d2"])
  const m = reduce(settled, { type: "result", resultId: 10, kind: "missing", predictions: null, storageObjectId: null, now: 6000 })
  expect(m).toMatchObject({ phase: "done", resultKind: "missing", resultId: 10 })
})

test("실패는 잡의 오류 코드와 문구를 오류로 올리고, 취소는 canceled 로 끝난다", () => {
  const e = reduce(inJob(), { type: "settled", job: job("failed", { error: { code: "inference.model_call_failed", message: "DE 문구" } }), now: 9 })
  expect(e).toMatchObject({ phase: "error", error: { code: "inference.model_call_failed", message: "DE 문구" }, endedAt: 9 })
  expect(e.job?.id).toBe(12)
  const c = reduce(inJob(), { type: "settled", job: job("canceled"), now: 9 })
  expect(c).toMatchObject({ phase: "canceled", endedAt: 9 })
})

test("취소 요청은 표시만 하고 상태는 그대로이며, 거절 문구는 따로 둔다", () => {
  const r = reduce(inJob(), { type: "cancel_requested" })
  expect(r).toMatchObject({ phase: "job", cancelRequested: true })
  expect(r.job?.status).toBe("queued")
  const f = reduce(inJob(), { type: "cancel_failed", message: "띄우는 중에는 취소할 수 없다" })
  expect(f).toMatchObject({ cancelRequested: false, cancelError: "띄우는 중에는 취소할 수 없다" })
})

test("진행률은 total 이 0 보다 클 때만, 취소 버튼은 대기 · 실행 중에만, 다시 붙으면 상태를 읽는 중이다", () => {
  expect(progressOf({ processed: 3, total: null })).toBeNull()
  expect(progressOf({ processed: 3, total: 0 })).toBeNull()
  expect(progressOf({ processed: null, total: 10 })).toBeNull()
  expect(progressOf({ processed: 25, total: 100 })).toEqual({ processed: 25, total: 100, percent: 25 })
  expect(["queued", "starting", "running", "succeeded", "failed", "canceled"].filter(canCancel)).toEqual(["queued", "running"])
  expect(statusWord("starting")).toBe("모델 띄우는 중")
  const a = reduce(INITIAL, { type: "attach", jobId: 4, now: 7 })
  expect(a).toMatchObject({ phase: "job", job: { id: 4, status: "unknown" } })
  expect(statusWord(a.job!.status)).toBe("상태를 읽는 중")
})

test("파일 입력은 올리는 중에서 시작해 올리기가 끝나야 보내는 중이 되고, 올리다 실패하면 오류가 된다", () => {
  const up = run([{ type: "start", rows, now: 1000, upload: true }])
  expect(up.phase).toBe("uploading")
  expect(reduce(up, { type: "start", rows: [], now: 5 })).toBe(up)
  expect(reduce(up, { type: "ok", resultId: 1, predictions: [], now: 2 }).phase).toBe("uploading")
  expect(reduce(up, { type: "uploaded" }).phase).toBe("sending")
  const failed = reduce(up, { type: "fail", notice: { code: "upload.route_missing", message: "m" }, now: 3 })
  expect(failed).toMatchObject({ phase: "error", error: { code: "upload.route_missing" } })
})

test("다시 붙기: 앞 조각을 읽어 잡의 답 앞에 놓고, 읽지 못하면 그 말을 남기며, 걸린 시간은 DE 실행 시간만 쓴다", () => {
  const attached = (extra: Action[]) =>
    run([{ type: "attach", jobId: 12, doneResultId: 9, now: 5000 }, { type: "settled", job: job("succeeded"), now: 6000 }, ...extra])
  const ok = attached([
    { type: "done_loaded", predictions: ["d1", "d2"] },
    { type: "result", resultId: 20, kind: "rows", predictions: ["j1"], storageObjectId: null, executionMs: 1234, now: 7000 },
  ])
  expect(ok).toMatchObject({ phase: "done", predictions: ["d1", "d2", "j1"], doneResultId: 9, doneError: null, reattached: true })
  expect(shownDuration(ok)).toEqual({ ms: 1234, fromDe: true })

  const bad = attached([
    { type: "done_failed", message: "앞 조각을 읽지 못했습니다" },
    { type: "result", resultId: 20, kind: "rows", predictions: ["j1"], storageObjectId: null, now: 7000 },
  ])
  expect(bad.doneError).toBe("앞 조각을 읽지 못했습니다")
  expect(bad.predictions).toEqual(["j1"])
  expect(shownDuration(bad)).toBeNull() // 붙은 때부터 잰 시간은 보이지 않는다

  const local = run([
    start,
    accepted,
    { type: "settled", job: job("succeeded"), now: 4000 },
    { type: "result", resultId: 20, kind: "rows", predictions: ["j1"], storageObjectId: null, now: 4500 },
  ])
  expect(shownDuration(local)).toEqual({ ms: 3500, fromDe: false })
})

test("대기 순번: 기다리는 중이고 값이 있을 때만 「대기 약 n번째」, 이번 알림에 없으면 지운다", () => {
  expect(queueWord({ status: "queued", queuePosition: 3 })).toBe("대기 약 3번째")
  expect(queueWord({ status: "queued", queuePosition: null })).toBeNull()
  expect(queueWord({ status: "queued" })).toBeNull()
  expect(queueWord({ status: "running", queuePosition: 3 })).toBeNull()
  let s = inJob()
  s = reduce(s, { type: "progress", status: "queued", processed: null, total: null, queuePosition: 2 })
  expect(queueWord(s.job!)).toBe("대기 약 2번째")
  s = reduce(s, { type: "progress", status: "queued", processed: null, total: null })
  expect(queueWord(s.job!)).toBeNull()
})

test("다시 시작: 진행 숫자가 줄어도 그대로 받고 시도 번호 · 다시 시작 · 소식 없음 초를 같이 싣는다", () => {
  let s = inJob()
  s = reduce(s, { type: "progress", status: "running", processed: 40, total: 100, attempt: 1 })
  s = reduce(s, { type: "progress", status: "running", processed: 10, total: 100, attempt: 2, restarted: true, silentSeconds: 70 })
  expect(s.job).toMatchObject({ processed: 10, total: 100, attempt: 2, restarted: true, silentSeconds: 70 })
})
