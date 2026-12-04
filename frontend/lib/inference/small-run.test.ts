import { expect, test, vi } from "vitest"

import type { DeResult } from "@/lib/de/client"
import { MAX_TOTAL_WAIT_MS } from "@/lib/de/predict-flow"
import { FILE_ROUTE_MISSING, createSmallRuns, type SmallRun, type SmallRunRequest } from "@/lib/inference/small-run"

type R = DeResult<never>
const wait: R = { kind: "wait", retryAfterSeconds: 2, code: "inference.model_waking", message: "모델이 준비 중입니다" }
const ok = (predictions: unknown[] = [1]): R => ({ kind: "ok", status: 200, data: { result_id: 901, predictions, provenance: "real" } as never })
const accepted: R = { kind: "ok", status: 202, data: { job_id: 88, status: "queued" } as never }
const fail = (status: number, code: string): R => ({ kind: "error", status, code, message: "실패", retryable: false, deMessage: null })

const req = (o: Partial<SmallRunRequest> = {}): SmallRunRequest => ({
  key: "k-1", versionId: 2, compositionId: 3, storageObjectId: null, rows: [{ a: 1 }], startedAt: 1000, modelId: "m", title: "모델", ...o,
})

// 보내기 · 시계 · 타이머를 모두 주입해 실제로 기다리지 않는다. 타이머는 모아 두었다가 손으로 울린다.
function setup(answers: R[], clock = { t: 1000 }) {
  const queue = [...answers]
  const next = async () => queue.shift() ?? answers[answers.length - 1]
  const predict = vi.fn(next)
  const predictFile = vi.fn(next)
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const waiting: SmallRun[] = []
  const settled: { run: SmallRun; seen: boolean }[] = []
  const runs = createSmallRuns({
    send: { predict: predict as never, predictFile: predictFile as never },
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
  // 엔진이 말한 예상 초가 알림에 실려 화면이 「엔진 예상 약 N초」 로 보일 수 있다.
  expect(waiting[0].state).toMatchObject({ kind: "waiting", notice: { retryAfterSeconds: 2 } })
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
