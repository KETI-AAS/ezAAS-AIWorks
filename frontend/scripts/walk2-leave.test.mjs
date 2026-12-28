// 떠나기 확인은 하던 일의 화면에서만(카드 0371 · 검수 회차 2 의 8 · 31번).  node --test scripts/walk2-leave.test.mjs
import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { mount } from "./hook-runner.mjs"
import { fakeWindow, jobs, load, nav } from "./screen-support.mjs"

const { LeaveGuard } = await load("components/deploy-engine/jobs/leave-guard.tsx")
const { breaksOnUnload, jobsOfScreen, navigatePrompt } = await load("lib/jobs/leave-guard.ts")

const job = (type, over = {}) => ({ id: type, type, status: "running", title: "t", updatedAt: 1, ...over })
const training = job("training", { href: "/training/runs/5" })

afterEach(() => {
  nav.pathname = "/"
})

test("8 · 31번: 그 일을 하던 화면에서만 묻고, 상관없는 화면과 끝난 일에는 묻지 않는다", () => {
  const asks = (list, path) => navigatePrompt(jobsOfScreen(list, path))
  for (const path of ["/my", "/models", "/admin", "/training", "/training/runs/4"]) assert.equal(asks([training], path), null, path)
  for (const path of ["/training/start", "/training/runs/5"]) assert.match(asks([training], path).message, /이동해도 계속 진행됩니다/, path)
  assert.match(asks([job("upload", { stopsOnNavigate: true })], "/models/reg-1/deploy").message, /추론은 다시 실행해야/)
  assert.ok(asks([job("register")], "/register"))
  assert.equal(asks([job("prep")], "/register/result/3"), null, "닫아도 계속된다고 적은 화면")
  assert.equal(asks([{ ...training, status: "completed" }], "/training/runs/5"), null)
})

test("31번: 브라우저 경고는 새로 고침이 끊는 일에만 건다", async () => {
  assert.equal(breaksOnUnload([job("register"), job("train-register"), job("upload")]).length, 3)
  const armed = async (list, path) => {
    const on = new Set()
    fakeWindow()
    const href = `http://screen.test${path}`
    const first = { __NA: true }
    const history = { state: first, replaceState(s) { this.state = s }, pushState(s) { this.state = s }, go() {} }
    Object.assign(window, { history, location: { href, pathname: path }, addEventListener: (n) => on.add(n), removeEventListener: (n) => on.delete(n) })
    globalThis.document = { addEventListener() {}, removeEventListener() {} }
    nav.pathname = path
    jobs.value = { jobs: list }
    const view = mount(LeaveGuard, {})
    await view.settle()
    const out = { unload: on.has("beforeunload"), kept: history.state !== first }
    view.unmount()
    return out
  }
  assert.deepEqual(await armed([training], "/my"), { unload: false, kept: false })
  assert.deepEqual(await armed([training], "/training/runs/5"), { unload: false, kept: true })
  assert.deepEqual(await armed([job("upload", { breaksOnLeave: true })], "/my"), { unload: true, kept: false })
})
