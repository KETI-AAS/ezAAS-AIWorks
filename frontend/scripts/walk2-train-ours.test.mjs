// 학습 결과 등록 · 취소 · 설정 칸(카드 0371 · 검수 회차 2 의 30 · 33 · 37 · 40번).  node --test scripts/walk2-train-ours.test.mjs
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"

import { mount, where } from "./hook-runner.mjs"
import { fakeWindow, h, html, jobs, load, textOf } from "./screen-support.mjs"

const { TrainRunStatus } = await load("components/deploy-engine/training/train-run-status.tsx")
const { TrainRegister } = await load("components/deploy-engine/training/train-register.tsx")
const { LockedFields, ParamFields } = await load("components/deploy-engine/training/train-settings-fields.tsx")
const { ConfirmDialog } = await load("components/confirm-dialog.tsx")
const { EMPTY_FORM, formFromContract } = await load("lib/training/form-defaults.ts")

const byId = (id) => where((el) => el.props["data-testid"] === id)
const noop = () => {}
let sent
beforeEach(() => {
  fakeWindow()
  sent = []
  jobs.value = { upsertJob: noop, trackRequest: ({ title, run }) => (sent.push(title), run()) }
  globalThis.EventSource = class {
    addEventListener() {}
    close() {}
  }
})

test("37번: 학습 취소는 확인 창을 거친 뒤에만 보낸다", async () => {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method ?? "GET"} ${url}`)
    return Response.json({ job_id: 5, kind: "train", status: "running", attempt: 1 })
  }
  const view = mount(TrainRunStatus, { jobId: 5 })
  const ask = await view.until(() => view.find(ConfirmDialog), "확인 창")
  assert.equal(ask.props.trigger.props.onClick, undefined, "누르는 것만으로는 취소하지 않는다")
  assert.equal(calls.filter((c) => !c.startsWith("GET")).length, 0)
  await ask.props.onConfirm()
  assert.equal(calls.filter((c) => !c.startsWith("GET")).length, 1)
  view.unmount()
})

const view = { kind: "ready", bundle: true, aasx: true, register: "on", lines: [], offReason: null, registeredText: null, versionId: null, draft: { name: "catboost 학습 5", taskType: "Regression" } }

test("33번: 등록 전에 이름을 보이고, 고친 이름으로 등록하며, 빈 이름은 막는다", async () => {
  const headers = []
  globalThis.fetch = async (url, init) => String(url).includes("?limit=") ? Response.json({ items: [] }) : (headers.push(new Headers(init.headers).get("X-Model-Name")), Response.json({ error: { code: "x", message: "시험" } }, { status: 400 }))
  const screen = mount(TrainRegister, { jobId: 5, view, onRegistered: noop })
  const input = () => screen.find(byId("train-register-name")).props
  const button = () => screen.find(byId("train-register")).props
  assert.equal(input().value, "catboost 학습 5")
  input().onChange({ target: { value: "  " } })
  await screen.settle()
  assert.equal(button().disabled, true)
  input().onChange({ target: { value: "두께 예측" } })
  await screen.settle()
  button().onClick()
  await screen.until(() => headers.length, "등록 요청")
  assert.equal(decodeURIComponent(headers[0]), "두께 예측")
  assert.equal(sent[0], "두께 예측 · 학습 5")
  screen.unmount()
})

test("30번: 없는 올리기 화면으로 보내지 않는다", () => {
  const page = html(h(TrainRegister, { jobId: 5, view, onRegistered: noop }))
  assert.doesNotMatch(page, /직접 올리|href="\/register"/)
  assert.match(page, /받는 것과 같은 모델 · 묶음 · AASX 가 등록/)
})

test("40번: 통과 기준은 끈 채로 시작하고, 켜 둔 사람의 선택은 모델을 바꿔도 남는다", () => {
  const locked = { problemType: "regression", params: [], algorithm: "catboost", target: "y" }
  const list = { algorithms: [], metrics: [{ name: "rmse", problem_types: ["regression"] }] }
  assert.equal(EMPTY_FORM.validationOn, false)
  assert.equal(formFromContract(locked, list, EMPTY_FORM).validationOn, false)
  assert.equal(formFromContract(locked, list, { ...EMPTY_FORM, validationOn: true }).validationOn, true)
})

test("40번: 설정 칸은 한국어 이름과 원래 이름을 같이 보이고, 모르는 설정은 원래 이름 그대로다", () => {
  const params = ["iterations", "l2_leaf_reg", "zz_new"].map((name) => ({ name, type: "int", default: 1 }))
  const text = textOf(h("div", null, h(ParamFields, { form: { params: {} }, set: noop, errors: {}, params }), h(LockedFields, { locked: { problemType: "binary_classification", algorithm: "catboost", target: "y" }, errors: {} })))
  for (const label of ["반복 횟수 (iterations)", "L2 정규화 (l2_leaf_reg)", "zz_new", "(binary_classification)"]) assert.ok(text.includes(label), label)
  assert.doesNotMatch(text, /zz_new \(/)
})
