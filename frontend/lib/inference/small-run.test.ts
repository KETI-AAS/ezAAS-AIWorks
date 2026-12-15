import { expect, test, vi } from "vitest"

import type { DeployEngineResult } from "@/lib/deploy-engine/client"
import { MAX_TOTAL_WAIT_MS } from "@/lib/deploy-engine/predict-flow"
import {
  FILE_ROUTE_MISSING,
  SERVING_RECHECK_MS,
  WAKING_NOTICE,
  createSmallRuns,
  type ServingDeps,
  type SmallRun,
  type SmallRunRequest,
} from "@/lib/inference/small-run"

type R = DeployEngineResult<never>
const wait: R = { kind: "wait", retryAfterSeconds: 2, code: "inference.model_waking", message: "모델이 준비 중입니다" }
const ok = (predictions: unknown[] = [1]): R => ({ kind: "ok", status: 200, data: { result_id: 901, predictions, provenance: "real" } as never })
const accepted: R = { kind: "ok", status: 202, data: { job_id: 88, status: "queued" } as never }
const fail = (status: number, code: string): R => ({ kind: "error", status, code, message: "실패", retryable: false, deMessage: null })

const req = (o: Partial<SmallRunRequest> = {}): SmallRunRequest => ({
  key: "k-1", versionId: 2, compositionId: 3, storageObjectId: null, rows: [{ a: 1 }], startedAt: 1000, modelId: "m", title: "모델", ...o,
})

// 보내기 · 시계 · 타이머를 모두 주입해 실제로 기다리지 않는다. 타이머는 모아 두었다가 손으로 울린다.
// serving 을 주면 줄 입력은 보내기 전에 판 상태를 읽는다(registry 0271). 없으면 예전 길(곧장 보내고 503 이면 다시)이다.
function setup(answers: R[], clock = { t: 1000 }, serving?: ServingDeps) {
  const queue = [...answers]
  const next = async () => queue.shift() ?? answers[answers.length - 1]
  const predict = vi.fn(next)
  const predictFile = vi.fn(next)
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const waiting: SmallRun[] = []
  const settled: { run: SmallRun; seen: boolean }[] = []
  const runs = createSmallRuns({
    send: { predict: predict as never, predictFile: predictFile as never },
    serving,
    now: () => clock.t,
    setTimer: (fn, ms) => {
      const t = { fn, ms, live: true }
      timers.push(t)
      return t
    },
    clearTimer: (t) => {
      if (t) (t as { live: boolean }).live = false
    },
    onWaiting: (r) => waiting.push(r),
    onSettled: (run, seen) => settled.push({ run, seen }),
  })
  const fire = async () => {
    const t = timers.filter((x) => x.live).pop()
    if (t) {
      t.live = false
      t.fn()
    }
    await flush()
  }
  return { runs, predict, predictFile, timers, waiting, settled, fire }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

test("503 이면 Retry-After 만큼 뒤 같은 키 · 같은 줄로 다시 보내고(기다림에 들어갈 때 알린다), 나오면 결과가 남는다", async () => {
  const { runs, predict, timers, waiting, fire } = setup([wait, ok([7])])
  runs.start(req())
  await flush()
  expect(runs.get(2)?.state.kind).toBe("waiting")
  expect(timers[0].ms).toBe(2000)
  expect(waiting).toHaveLength(1)
  await fire()
  expect(predict).toHaveBeenCalledTimes(2)
  expect(predict).toHaveBeenNthCalledWith(1, 2, 3, [{ a: 1 }], "k-1")
  expect(predict).toHaveBeenNthCalledWith(2, 2, 3, [{ a: 1 }], "k-1")
  expect(runs.get(2)?.state).toMatchObject({ kind: "ok", resultId: 901, predictions: [7] })
})

test("화면을 떠나 있어도(구독 없음) 다시 보내기가 이어져 결과가 남고, 돌아와 구독하면 한 번 받아 가며 그 뒤에는 되풀이하지 않는다", async () => {
  const { runs, settled, fire } = setup([wait, ok([5])])
  const screen: SmallRun[] = []
  const off = runs.subscribe(2, (r) => screen.push(r))
  runs.start(req())
  await flush()
  expect(screen.map((r) => r.state.kind)).toEqual(["sending", "waiting"])
  off() // 화면을 떠남
  await fire()
  expect(settled).toHaveLength(1)
  expect(settled[0].seen).toBe(false)
  const back: SmallRun[] = []
  runs.subscribe(2, (r) => back.push(r))
  expect(back).toHaveLength(1)
  expect(back[0].state).toMatchObject({ kind: "ok", predictions: [5] })
  const again: SmallRun[] = []
  runs.subscribe(2, (r) => again.push(r))
  expect(again).toHaveLength(0)
})

test("돌아왔을 때 아직 기다리는 중이면 기다림 상태를 이어받고, 켜짐 알림이 오면(꺼짐 → 켜짐 한 번) 시계를 기다리지 않고 바로 다시 보낸다", async () => {
  const { runs, predict, fire } = setup([wait, ok()])
  runs.start(req())
  await flush()
  const back: SmallRun[] = []
  runs.subscribe(2, (r) => back.push(r))
  expect(back[0].state.kind).toBe("waiting")
  runs.notifyServing(2, "waking")
  runs.notifyServing(2, "on")
  await flush()
  expect(predict).toHaveBeenCalledTimes(2)
  expect(back.at(-1)?.state.kind).toBe("ok")
  runs.notifyServing(2, "on") // 이미 끝난 실행은 다시 보내지 않는다
  await fire()
  expect(predict).toHaveBeenCalledTimes(2)
})

test("실패: 엔진 오류는 그대로 failed, 파일 입력이 길을 못 찾으면 안내 문구, 202 는 잡으로 넘어감, 대기 상한을 넘으면 시간 넘김", async () => {
  const a = setup([fail(422, "inference.bad_input")])
  a.runs.start(req())
  await flush()
  expect(a.runs.get(2)?.state).toMatchObject({ kind: "failed", notice: { code: "inference.bad_input" } })
  expect(a.runs.holdOf(2)).toEqual({ pending: false, failed: "실패" })

  const b = setup([fail(404, "http.404")])
  b.runs.start(req({ storageObjectId: 77 }))
  await flush()
  expect(b.predictFile).toHaveBeenCalledWith(2, 3, 77, "k-1")
  expect(b.runs.get(2)?.state).toMatchObject({ kind: "failed", notice: { message: FILE_ROUTE_MISSING } })

  const c = setup([accepted])
  c.runs.start(req())
  await flush()
  expect(c.runs.get(2)?.state).toMatchObject({ kind: "accepted", jobId: 88 })

  const d = setup([wait], { t: 1000 + MAX_TOTAL_WAIT_MS })
  d.runs.start(req())
  await flush()
  expect(d.runs.get(2)?.state).toMatchObject({ kind: "failed", notice: { code: "wait.timeout" } })
  expect(d.timers).toHaveLength(0)
})

test("새 실행은 옛 실행의 타이머를 끄고 옛 답은 버린다", async () => {
  const { runs, timers } = setup([wait, ok([2])])
  runs.start(req({ key: "k-old" }))
  await flush()
  expect(timers.filter((t) => t.live)).toHaveLength(1)
  runs.start(req({ key: "k-new" }))
  expect(timers.filter((t) => t.live)).toHaveLength(0)
  await flush()
  expect(runs.get(2)?.request.key).toBe("k-new")
  expect(runs.get(2)?.state.kind).toBe("ok")
  expect(runs.holdOf(2)).toEqual({ pending: false, failed: null })
})

test("outcomeOf: 지켜보기를 시작한 뒤 시작한 실행의 끝난 모양만 알린다(결과 · 실패 · 아직 · 큰 추론으로 넘어감 · 옛 실행은 null)", async () => {
  const a = setup([wait, ok()])
  a.runs.start(req())
  await flush()
  expect(a.runs.outcomeOf(2, 1000)).toBeNull() // 아직 기다리는 중
  await a.fire()
  expect(a.runs.outcomeOf(2, 1000)).toBe("ok")
  expect(a.runs.outcomeOf(2, 1001)).toBeNull() // 지켜보기가 이 실행보다 나중에 시작했다 = 옛 실행
  expect(a.runs.outcomeOf(9, 0)).toBeNull()

  const b = setup([fail(422, "inference.bad_input")])
  b.runs.start(req())
  await flush()
  expect(b.runs.outcomeOf(2, 1000)).toBe("failed")

  const c = setup([accepted])
  c.runs.start(req())
  await flush()
  expect(c.runs.outcomeOf(2, 1000)).toBeNull()
})

// ── registry 0271: 꺼진 판에 줄 입력을 보내기 전에 깨우고, 켜진 뒤에만 predict 를 한 번 보낸다 ──

type Read = Awaited<ReturnType<ServingDeps["read"]>>
const st = (state: string, error_code: string | null = null): Read => ({ kind: "ok", status: 200, data: { serving: { state, error_code } } })
// 읽을 때마다 states 를 앞에서 하나씩(마지막 값은 되풀이). wake 는 202 아니면 넘긴 답.
function fakeServing(states: (string | Read)[], wakeAnswer: Awaited<ReturnType<ServingDeps["wake"]>> = { kind: "ok", status: 202, data: {} }) {
  const queue = states.map((x) => (typeof x === "string" ? st(x) : x))
  const read = vi.fn(async () => (queue.length > 1 ? queue.shift()! : queue[0]))
  const wake = vi.fn(async () => wakeAnswer)
  return { read, wake, deps: { read, wake } as ServingDeps }
}

test("0271 꺼진 판: 깨우기를 한 번 부르고 켜질 때까지 predict 를 보내지 않으며, 켜짐 알림이 오면 predict 한 번으로 결과", async () => {
  const sv = fakeServing(["off", "waking"])
  const { runs, predict, timers, waiting, fire } = setup([ok([7])], { t: 1000 }, sv.deps)
  const screen: SmallRun[] = []
  runs.subscribe(2, (r) => screen.push(r))
  runs.start(req())
  await flush()
  expect(sv.wake).toHaveBeenCalledTimes(1)
  expect(sv.wake).toHaveBeenCalledWith(2)
  expect(predict).toHaveBeenCalledTimes(0)
  expect(runs.get(2)?.state).toEqual({ kind: "waiting", notice: WAKING_NOTICE })
  expect(waiting).toHaveLength(1) // 공급자가 서빙 지켜보기를 건다(위 띠 칩)
  expect(timers.filter((t) => t.live).map((t) => t.ms)).toEqual([SERVING_RECHECK_MS])
  await fire() // 다시 읽기: 아직 깨우는 중
  expect(sv.wake).toHaveBeenCalledTimes(1)
  expect(predict).toHaveBeenCalledTimes(0)
  runs.notifyServing(2, "on")
  await flush()
  expect(predict).toHaveBeenCalledTimes(1)
  expect(predict).toHaveBeenCalledWith(2, 3, [{ a: 1 }], "k-1")
  expect(runs.get(2)?.state).toMatchObject({ kind: "ok", predictions: [7] })
  expect(screen.map((r) => r.state.kind)).toEqual(["sending", "waiting", "waiting", "ok"])
  expect(timers.filter((t) => t.live)).toHaveLength(0)
})

test("0271 켜짐 알림이 없어도 다시 읽기만으로 켜짐을 보고 predict 를 한 번 보낸다", async () => {
  const sv = fakeServing(["off", "waking", "waking", "on"])
  const { runs, predict, fire } = setup([ok()], { t: 1000 }, sv.deps)
  runs.start(req())
  await flush()
  await fire()
  await fire()
  expect(predict).toHaveBeenCalledTimes(0)
  await fire()
  expect(sv.read).toHaveBeenCalledTimes(4)
  expect(sv.wake).toHaveBeenCalledTimes(1)
  expect(predict).toHaveBeenCalledTimes(1)
  expect(runs.get(2)?.state.kind).toBe("ok")
})

test("0271 켜진 판은 깨우지 않고 곧장 한 번 보낸다 · 이미 깨우는 중이면 깨우기를 다시 부르지 않는다", async () => {
  const a = fakeServing(["on"])
  const on = setup([ok()], { t: 1000 }, a.deps)
  on.runs.start(req())
  await flush()
  expect(a.wake).toHaveBeenCalledTimes(0)
  expect(on.predict).toHaveBeenCalledTimes(1)
  expect(on.runs.get(2)?.state.kind).toBe("ok")

  const b = fakeServing(["waking"])
  const waking = setup([ok()], { t: 1000 }, b.deps)
  waking.runs.start(req())
  await flush()
  expect(b.wake).toHaveBeenCalledTimes(0)
  expect(waking.predict).toHaveBeenCalledTimes(0)
  expect(waking.runs.get(2)?.state).toEqual({ kind: "waiting", notice: WAKING_NOTICE })
})

test("0271 꺼지는 중이면 깨우지 않고(엔진이 409) 꺼짐 알림이 온 순간 깨운 뒤 켜지면 보낸다", async () => {
  const sv = fakeServing(["sleeping", "off", "waking"])
  const { runs, predict } = setup([ok()], { t: 1000 }, sv.deps)
  runs.start(req())
  await flush()
  expect(sv.wake).toHaveBeenCalledTimes(0)
  expect(runs.get(2)?.state).toMatchObject({ kind: "waiting", notice: { code: "inference.model_sleeping" } })
  runs.notifyServing(2, "off")
  await flush()
  expect(sv.wake).toHaveBeenCalledTimes(1)
  expect(predict).toHaveBeenCalledTimes(0)
  runs.notifyServing(2, "waking")
  runs.notifyServing(2, "on")
  await flush()
  expect(predict).toHaveBeenCalledTimes(1)
  expect(runs.get(2)?.state.kind).toBe("ok")
})

test("0271 실패: 깨운 판이 failed 가 되면 까닭 글로 끝내고 다시 깨우지 않는다 · 처음부터 failed 인 판은 깨운다", async () => {
  const sv = fakeServing(["failed", "waking", st("failed", "serving.wake_timeout")])
  const { runs, predict, fire } = setup([ok()], { t: 1000 }, sv.deps)
  runs.start(req())
  await flush()
  expect(sv.wake).toHaveBeenCalledTimes(1) // 처음 failed → 깨움
  await fire()
  await fire()
  expect(sv.wake).toHaveBeenCalledTimes(1)
  expect(predict).toHaveBeenCalledTimes(0)
  const s = runs.get(2)?.state
  expect(s).toMatchObject({ kind: "failed", notice: { code: "serving.wake_timeout" } })
  expect(s?.kind === "failed" && s.notice.message).toContain("모델을 켜지 못했습니다")
  expect(s?.kind === "failed" && s.notice.message).toContain("제한 시간")
})

test("0271 시간 상한: 깨우기가 상한을 넘으면 predict 없이 까닭 글로 끝낸다", async () => {
  const clock = { t: 1000 }
  const sv = fakeServing(["off", "waking"])
  const { runs, predict, fire, timers } = setup([ok()], clock, sv.deps)
  runs.start(req())
  await flush()
  expect(runs.get(2)?.state.kind).toBe("waiting")
  clock.t = 1000 + MAX_TOTAL_WAIT_MS - 1000
  await fire()
  // 남은 1초까지만 기다린다
  expect(timers.filter((t) => t.live).map((t) => t.ms)).toEqual([1000])
  clock.t = 1000 + MAX_TOTAL_WAIT_MS
  await fire()
  expect(predict).toHaveBeenCalledTimes(0)
  const s = runs.get(2)?.state
  expect(s).toMatchObject({ kind: "failed", notice: { code: "wait.timeout" } })
  expect(s?.kind === "failed" && s.notice.message).toContain("600초를 기다려도 모델이 켜지지 않아")
  expect(timers.filter((t) => t.live)).toHaveLength(0)
})

test("0271 깨우기 거절: 꺼지는 중으로 바뀐 409 는 기다리고, 그 밖의 거절은 엔진 까닭 그대로 끝낸다", async () => {
  const a = fakeServing(["off"], fail(409, "serving.cannot_wake") as never)
  const raced = setup([ok()], { t: 1000 }, a.deps)
  raced.runs.start(req())
  await flush()
  expect(raced.runs.get(2)?.state.kind).toBe("waiting")
  expect(raced.predict).toHaveBeenCalledTimes(0)

  const b = fakeServing(["off"], fail(409, "serving.model_unverified") as never)
  const refused = setup([ok()], { t: 1000 }, b.deps)
  refused.runs.start(req())
  await flush()
  expect(refused.predict).toHaveBeenCalledTimes(0)
  expect(refused.runs.get(2)?.state).toMatchObject({ kind: "failed", notice: { code: "serving.model_unverified" } })
})

test("0271 파일 입력은 상태를 읽지 않고 예전처럼 곧장 보낸다(엔진이 꺼진 판을 잡으로 넘겨 503 이 없다) · 상태를 못 읽으면 보내 본다", async () => {
  const a = fakeServing(["off"])
  const file = setup([accepted], { t: 1000 }, a.deps)
  file.runs.start(req({ storageObjectId: 77 }))
  await flush()
  expect(a.read).toHaveBeenCalledTimes(0)
  expect(a.wake).toHaveBeenCalledTimes(0)
  expect(file.predictFile).toHaveBeenCalledTimes(1)
  expect(file.runs.get(2)?.state.kind).toBe("accepted")

  const b = fakeServing([fail(502, "relay.bad_gateway") as never])
  const unread = setup([ok()], { t: 1000 }, b.deps)
  unread.runs.start(req())
  await flush()
  expect(b.wake).toHaveBeenCalledTimes(0)
  expect(unread.predict).toHaveBeenCalledTimes(1)
  expect(unread.runs.get(2)?.state.kind).toBe("ok")
})

test("0271 켜진 것을 보고 보냈는데 503 이면, 다음에는 predict 가 아니라 상태부터 다시 읽는다", async () => {
  const sv = fakeServing(["on", "waking"])
  const { runs, predict, fire } = setup([wait, ok([3])], { t: 1000 }, sv.deps)
  runs.start(req())
  await flush()
  expect(predict).toHaveBeenCalledTimes(1)
  expect(runs.get(2)?.state.kind).toBe("waiting")
  await fire() // Retry-After 뒤: 상태 읽기 → 아직 깨우는 중 → predict 안 보냄
  expect(sv.read).toHaveBeenCalledTimes(2)
  expect(predict).toHaveBeenCalledTimes(1)
  runs.notifyServing(2, "on")
  await flush()
  expect(predict).toHaveBeenCalledTimes(2)
  expect(runs.get(2)?.state).toMatchObject({ kind: "ok", predictions: [3] })
})

test("0271 깨우는 사이 새 실행이 들어오면 옛 실행은 보내지 않는다", async () => {
  const sv = fakeServing(["off", "on"])
  const { runs, predict } = setup([ok([9])], { t: 1000 }, sv.deps)
  runs.start(req({ key: "k-old" }))
  runs.start(req({ key: "k-new" }))
  await flush()
  await flush()
  expect(predict.mock.calls.every((c) => c[3] === "k-new")).toBe(true)
  expect(runs.get(2)?.request.key).toBe("k-new")
})
