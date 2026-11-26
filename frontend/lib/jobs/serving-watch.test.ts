import { expect, test, vi } from "vitest"

import type { DeResult, ModelVersionStatus } from "@/lib/de/client"
import { SERVING_WATCH_KEY, createServingWatch, parseWatched, servingActivityId, type ServingActivity } from "@/lib/jobs/serving-watch"

const status = (state: string, desired = "on", error_code: string | null = null): DeResult<ModelVersionStatus> => ({
  kind: "ok",
  status: 200,
  data: { ai_model_version_id: 2, prepare: null, serving: { state, desired_state: desired, changed_at: null, error_code } },
})
const target = { versionId: 2, modelId: "predictive-maintenance", title: "예지 보전 · 버전 2", startedAt: 1000 }

function setup(opts: { reads: DeResult<ModelVersionStatus>[]; now?: () => number; hold?: (v: number) => { pending: boolean; failed: string | null }; maxWaitMs?: number }) {
  const store = new Map<string, string>()
  const seen: ServingActivity[] = []
  const states: string[] = []
  const queue = [...opts.reads]
  const read = vi.fn(async () => queue.shift() ?? opts.reads[opts.reads.length - 1])
  const w = createServingWatch({
    read,
    upsert: (a) => seen.push(a),
    now: opts.now ?? (() => 2000),
    onState: (_v, s) => states.push(s),
    hold: opts.hold,
    maxWaitMs: opts.maxWaitMs,
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
  })
  return { w, seen, states, read, store }
}

test("지켜보기 시작: 진행 중 활동(종류 serving · 모델 화면 주소 · 시작한 때)이 올라가고 저장되며, 같은 판을 또 걸어도 처음 그대로다", () => {
  const { w, seen, store } = setup({ reads: [status("waking")] })
  expect(w.watch(target)).toBe(true)
  expect(w.watch({ ...target, startedAt: 9999 })).toBe(false)
  expect(seen).toEqual([{ id: "serving-2", type: "serving", status: "running", title: "예지 보전 · 버전 2", href: "/models/predictive-maintenance/deploy", startedAt: 1000 }])
  expect(JSON.parse(store.get(SERVING_WATCH_KEY) ?? "[]")).toEqual([target])
})

test("화면이 없어도 계속 읽는다: waking 인 동안은 읽기만 쌓이고 활동은 그대로 진행 중, on 이 되면 끝 활동(completed)이 한 번 올라가고 지켜보기가 끝난다", async () => {
  const { w, seen, states, read, store } = setup({ reads: [status("waking"), status("waking"), status("on")] })
  w.watch(target)
  await w.tick()
  await w.tick()
  expect(read).toHaveBeenCalledTimes(2)
  expect(seen).toHaveLength(1)
  expect(w.has(2)).toBe(true)
  await w.tick()
  expect(states).toEqual(["waking", "waking", "on"])
  expect(seen).toHaveLength(2)
  expect(seen[1]).toMatchObject({ id: "serving-2", status: "completed", title: "예지 보전 · 버전 2", at: 2000, startedAt: 1000 })
  expect(w.has(2)).toBe(false)
  expect(JSON.parse(store.get(SERVING_WATCH_KEY) ?? "null")).toEqual([])
  await w.tick() // 끝난 판은 더 읽지 않는다
  expect(read).toHaveBeenCalledTimes(3)
})

test("on 이 되어도 같은 판의 작은 추론이 나가는 중이면 끝내지 않고, 끝나면 그 결과대로 끝낸다(실패면 failed 에 까닭)", async () => {
  let hold = { pending: true, failed: null as string | null }
  const { w, seen } = setup({ reads: [status("on")], hold: () => hold })
  w.watch(target)
  await w.tick()
  expect(w.has(2)).toBe(true)
  expect(seen.map((a) => a.status)).toEqual(["running"])
  hold = { pending: false, failed: "입력이 맞지 않습니다" }
  await w.tick()
  expect(seen[1]).toMatchObject({ status: "failed", title: "예지 보전 · 버전 2 · 추론을 보내지 못했습니다: 입력이 맞지 않습니다" })
})

test("끝나는 길: failed · 판 없음(404) · 시간 넘김은 failed, 꺼짐은 켤 뜻이 없을 때만 canceled(켤 뜻이 있으면 계속 지켜본다)", async () => {
  const a = setup({ reads: [status("failed", "on", "model.load_failed")] })
  a.w.watch(target)
  await a.w.tick()
  expect(a.seen[1]).toMatchObject({ status: "failed", title: "예지 보전 · 버전 2 · 켜지지 않았습니다(model.load_failed)" })

  const b = setup({ reads: [{ kind: "error", status: 404, code: "model_version.not_found", message: "", retryable: false, deMessage: null }] })
  b.w.watch(target)
  await b.w.tick()
  expect(b.seen[1]).toMatchObject({ status: "failed", title: "예지 보전 · 버전 2 · 버전을 찾지 못했습니다" })

  const c = setup({ reads: [status("waking")], now: () => 1000 + 600_000, maxWaitMs: 600_000 })
  c.w.watch(target)
  await c.w.tick()
  expect(c.seen[1]).toMatchObject({ status: "failed", title: "예지 보전 · 버전 2 · 600초를 기다려도 켜지지 않았습니다" })

  const d = setup({ reads: [status("off", "on")] })
  d.w.watch(target)
  await d.w.tick()
  expect(d.w.has(2)).toBe(true)
  const e = setup({ reads: [status("off", "off")] })
  e.w.watch(target)
  await e.w.tick()
  expect(e.seen[1]).toMatchObject({ status: "canceled" })
})

test("읽기가 실패해도(닿지 못함) 지켜보기는 이어진다", async () => {
  const { w, seen } = setup({ reads: [{ kind: "wait", retryAfterSeconds: 5, code: "relay.unreachable", message: "닿지 못함" }, status("on")] })
  w.watch(target)
  await w.tick()
  expect(w.has(2)).toBe(true)
  await w.tick()
  expect(seen[1]).toMatchObject({ status: "completed" })
})

test("새로고침 복원: 저장해 둔 판은 처음 시작한 때 그대로 진행 중으로 올라가고, 깨진 저장은 버린다", () => {
  const { w, seen, store } = setup({ reads: [status("waking")] })
  store.set(SERVING_WATCH_KEY, JSON.stringify([target, { versionId: "x" }, null]))
  expect(w.restore()).toBe(1)
  expect(seen).toEqual([expect.objectContaining({ id: servingActivityId(2), status: "running", startedAt: 1000 })])
  expect(parseWatched("{깨짐")).toEqual([])
  expect(parseWatched(null)).toEqual([])
})
