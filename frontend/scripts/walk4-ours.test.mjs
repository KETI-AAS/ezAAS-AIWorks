// 검수 회차 4 에서 나온 광소장님 코드 결함 고침(카드 0378).  node --test scripts/walk4-ours.test.mjs
import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { mount, where } from "./hook-runner.mjs"
import { fakeWindow, h, jobs, load, nav, textOf } from "./screen-support.mjs"

const { LeaveGuard } = await load("components/deploy-engine/jobs/leave-guard.tsx")
const { useTrainSubmit } = await load("hooks/use-train-submit.ts")
const { idleView, runTable } = await load("lib/works/table-infer/run.ts")
const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
const { registerModel } = await load("lib/register/client.ts")
const M = await load("lib/register/model-match.ts")

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
  nav.pathname = "/"
})

/* ── 뒤로 가기 확인 창 ── */

const TREE = "__PRIVATE_NEXTJS_INTERNALS_TREE"
const START = "/training/start"

/**
 * 브라우저 역사와 Next(16.2.6) 라우터의 흉내. Next 는 __NA 가 든 replaceState 를 자기 것으로 보고 usePathname 을 그대로 두며,
 * 없는 것이면 지금 칸의 표시를 채우고 경로를 맞춘다. popstate 에서는 늘 주소를 따라간다.
 */
async function browser() {
  fakeWindow()
  const cells = [{ url: "/models", state: { __NA: true, [TREE]: "models" } }, { url: START, state: { __NA: true, [TREE]: "start" } }]
  let at = 1
  const listeners = []
  const route = () => (nav.pathname = cells[at].url)
  const move = async (delta) => {
    if (!cells[at + delta]) return
    at += delta
    for (const f of [...listeners]) f({ state: cells[at].state })
    route()
    await sync()
  }
  const history = {
    get state() { return cells[at].state },
    replaceState(state, _t, url) { cells[at] = { url: new URL(url, location.href).pathname, state } },
    pushState(state, _t, url) { cells.splice(at + 1, Infinity, { url: new URL(url, location.href).pathname, state }); at++ },
    go: (delta) => void setTimeout(() => move(delta), 0),
  }
  const location = { get href() { return `http://screen.test${cells[at].url}` }, get pathname() { return cells[at].url } }
  Object.assign(window, { history, location, addEventListener: (n, f) => n === "popstate" && listeners.push(f), removeEventListener() {} })
  globalThis.document = { addEventListener() {}, removeEventListener() {} }
  nav.pathname = START
  jobs.value = { jobs: [], upsertJob: (j) => { jobs.value = { ...jobs.value, jobs: [{ ...j, updatedAt: 1 }, ...jobs.value.jobs.filter((o) => o.id !== j.id)] } } }

  // 부모(값이 바뀌면 다시 그림)를 흉내 낸다: LeaveGuard 를 hook 째로 부르는 부품.
  let redraw
  const { useState } = await import("react")
  const guard = mount(function Host() {
    redraw = useState(0)[1]
    return LeaveGuard()
  })
  const inner = history.replaceState
  history.replaceState = (state, t, url) => {
    if (state?.__NA) return inner.call(history, state, t, url)
    inner.call(history, { ...state, __NA: history.state?.__NA, [TREE]: history.state?.[TREE] }, t, url)
    route()
  }
  let n = 0
  const sync = async () => {
    redraw(++n)
    await guard.settle()
  }
  await sync()

  const button = (label) => guard.find(where((el) => el.props.children === label)).props.onClick
  const press = async (label) => {
    button(label)()
    await new Promise((r) => setTimeout(r, 5))
    await sync()
  }
  return {
    sync,
    back: () => move(-1),
    stay: () => press("머무르기"),
    leave: () => press("이동"),
    asked: () => guard.find(where((el) => typeof el.props.onOpenChange === "function")).props.open,
    url: () => cells[at].url,
    urls: () => cells.map((c) => c.url),
    end: (id, status) => {
      jobs.value.upsertJob({ ...jobs.value.jobs.find((j) => j.id === id), status })
      return sync()
    },
    running: (id) => {
      jobs.value.upsertJob({ id: `x${id}`, type: "training", status: "running", title: "t", href: `/training/runs/${id}` })
      return sync()
    },
    /** 학습 시작 단추: 진짜 use-train-submit 을 부른다. */
    async start(id) {
      globalThis.fetch = async () => Response.json({ job_id: id, status: "queued" }, { status: 202 })
      let submit
      const locked = { versionId: 1, algorithm: "a", params: [], problemType: null }
      const view = mount(() => ((submit = useTrainSubmit(FORM, { algorithms: [] }, locked).submit), null))
      await submit()
      view.unmount()
      await sync()
      assert.equal(cells[at].url, `/training/runs/${id}`, "학습이 시작되어 주소가 바뀌었다")
      return jobs.value.jobs[0].id
    },
  }
}
const { EMPTY_FORM } = await load("lib/training/form-defaults.ts")
const FORM = { ...EMPTY_FORM, composition: "3", dataset: "4" }

/** 뒤로 가기 → 창 → 머무르기를 세 번. 매번 묻고 주소가 그대로여야 한다. */
async function staysAt(b, url) {
  for (let i = 1; i <= 3; i++) {
    await b.back()
    assert.equal(b.asked(), true, `${i}번째 뒤로 가기에 묻는다`)
    assert.equal(b.url(), url, `${i}번째: 창이 떠 있는 동안 주소`)
    await b.stay()
    assert.equal(b.asked(), false)
    assert.equal(b.url(), url, `${i}번째: 머무른 뒤 주소`)
  }
}

test("새 1: 학습을 시작한 뒤 첫 뒤로 가기부터 매번 묻고, 「이동」 한 번이면 앞 화면으로 간다", async () => {
  const b = await browser()
  await b.start(7)
  assert.equal(nav.pathname, "/training/runs/7", "라우터도 새 주소를 안다")
  await staysAt(b, "/training/runs/7")
  await b.back()
  await b.leave()
  assert.equal(b.url(), "/models")
})

test("새 2: 지킴 칸이 학습 시작보다 먼저 쌓였어도 머무른 뒤 주소가 /training/start 로 돌아가지 않는다", async () => {
  const b = await browser()
  await b.running(3)
  assert.deepEqual(b.urls(), ["/models", START, START])
  await b.start(8)
  await staysAt(b, "/training/runs/8")
})

test("새 1: 취소하고 다시 시작해도 묻고, 앞 작업의 주소가 남지 않는다", async () => {
  const b = await browser()
  await b.end(await b.start(7), "canceled")
  await b.start(8)
  await staysAt(b, "/training/runs/8")
  assert.deepEqual(b.urls(), ["/models", "/training/runs/8", "/training/runs/8"])
})

test("새 2: 아래 칸에 옛 주소가 남은 채 학습이 끝났으면 뒤로 가기 한 번에 묻지 않고 앞 화면으로 간다", async () => {
  const b = await browser()
  await b.running(3)
  const id = await b.start(8)
  await b.end("x3", "completed")
  await b.end(id, "completed")
  assert.deepEqual(b.urls(), ["/models", START, "/training/runs/8"])
  await b.back()
  await new Promise((r) => setTimeout(r, 10))
  await b.sync()
  assert.equal(b.asked(), false)
  assert.equal(b.url(), "/models")
})

test("새 1: 라우터가 새 주소를 늦게 따라와도 방금 연 창을 닫지 않는다. 다른 화면으로 가면 닫는다", async () => {
  const b = await browser()
  await b.start(7)
  nav.pathname = START
  await b.sync()
  await b.running(7)
  await b.back()
  nav.pathname = "/training/runs/7"
  await b.sync()
  assert.equal(b.asked(), true)
  nav.pathname = "/my"
  await b.sync()
  assert.equal(b.asked(), false)
})

/* ── 끄는 중 추론 ── */

const ok = (data) => ({ kind: "ok", status: 200, data })

/** states 를 차례로 답하고 마지막 것을 되풀이한다. 켜기는 엔진처럼 끄는 중이면 거절한다. */
function port(states, refuse = 0) {
  const calls = []
  let reads = 0
  let state = null
  return {
    calls,
    serving: async () => {
      state = states[Math.min(reads++, states.length - 1)]
      return ok({ serving: { state, changed_at: null } })
    },
    wake: async () => {
      calls.push(`wake@${state}`)
      return state === "sleeping" || refuse-- > 0 ? { kind: "error", status: 409, code: "serving.cannot_wake", message: "m", deMessage: "지금 상태 sleeping 에서는 할 수 없다" } : ok({ state: "waking" })
    },
    send: async () => ok({ result_id: 1, predictions: [1] }),
    result: async () => ok({ result_id: 1, predictions: [1], prediction_count: 1, execution_ms: 1 }),
    pause: async () => {},
    now: () => 0,
  }
}
const inferWith = async (states, refuse) => {
  const p = port(states, refuse)
  const seen = []
  await runTable(p, { rows: [{ x: 1 }] }, { ...idleView, serving: "sleeping" }, (v) => seen.push(v), () => false)
  return { p, seen, last: seen.at(-1) }
}

test("새 3: 끄는 중에 추론하면 다 꺼질 때까지 되묻고, 꺼진 뒤 한 번 켜서 끝까지 간다", async () => {
  const { p, seen, last } = await inferWith(["sleeping", "sleeping", "off", "waking", "on"])
  assert.deepEqual([last.phase, last.error], ["done", null])
  assert.deepEqual(p.calls, ["wake@off"])
  assert.deepEqual([...new Set(seen.map((v) => v.serving))], ["sleeping", "off", "waking", "on"], "바뀐 상태가 화면으로 흐른다")
  const waiting = seen.find((v) => v.phase === "waking" && v.serving === "sleeping")
  assert.match(textOf(h(TableRunProgress, { view: waiting, now: 0, expectedSeconds: null })), /모델이 꺼지면 다시 켜려고 기다리는 중/)
})

test("새 3: 켜는 사이에 누가 꺼도 다시 켜고, 단계 줄이 겹치지 않는다", async () => {
  const { p, last } = await inferWith(["off", "waking", "sleeping", "off", "on"])
  assert.equal(last.phase, "done")
  assert.deepEqual(p.calls, ["wake@off", "wake@off"])
  assert.deepEqual(last.log.map((s) => `${s.id}:${s.status}`), ["check", "wake", "ready", "send", "answer"].map((id) => `${id}:done`))
})

test("새 3: 상태를 읽은 바로 뒤 꺼지기 시작해 켜기가 거절돼도 기다렸다 다시 켠다", async () => {
  const { p, last } = await inferWith(["off", "sleeping", "off", "on"], 1)
  assert.deepEqual([last.phase, last.error], ["done", null])
  assert.deepEqual(p.calls, ["wake@off", "wake@off"])
})

/* ── 한글 파일 이름 · 묶음 글 ── */

test("새 4: 등록 요청이 한글 파일 이름을 그대로 싣는다(머리글은 ASCII)", async () => {
  let sent
  globalThis.fetch = async (_url, init) => ((sent = init.headers["X-File-Name"]), Response.json({}))
  const name = "회차4-바로죽는모델 50%.zip"
  await registerModel({ hubInstanceKey: "1", modelName: "m", taskType: "t", pythonVersion: "", bundle: new File(["x"], name), inferenceFields: {} })
  assert.match(sent, /^[\x20-\x7e]+$/)
  assert.equal(decodeURIComponent(sent), name)
})

test("새 5: 읽은 묶음에는 「읽지 못해」 라고 하지 않는다. 정말 못 읽은 파일의 글은 그대로다", () => {
  const same = { item: "프레임워크", result: "same", shape: true }
  const unable = { item: "프레임워크", result: "unable", shape: true }
  const note = (row, fileName, kind) => M.verdictOf([row], [], { fileName, got: { kind } }).note
  assert.equal(note(same, "a.zip", "zip"), "묶음은 읽었지만 맞댈 정보가 없어 프레임워크만 맞댔어요 — 나머지는 등록 뒤 서빙 시험에서 AI 엔진이 확인해요")
  assert.equal(note(unable, "a.zip", "zip"), "묶음은 읽었지만 AAS 와 맞댈 정보가 없어요 — 등록 뒤 서빙 시험에서 AI 엔진이 확인해요")
  assert.match(note(same, "m.cbm", "tool-only"), /안은 읽지 못해/)
  assert.match(note(unable, "a.zip", "unreadable"), /안을 읽지 못해/)
})
