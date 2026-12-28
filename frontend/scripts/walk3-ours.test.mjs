// 검수 회차 3 에서 나온 우리 코드의 결함(카드 0377).  node --test scripts/walk3-ours.test.mjs
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { beforeEach, test } from "node:test"

import { mount, where } from "./hook-runner.mjs"
import { fakeWindow, h, jobs, load, root, textOf } from "./screen-support.mjs"

const { TrainRegister } = await load("components/deploy-engine/training/train-register.tsx")
const { TableInputCard } = await load("components/works/inference-table/input-tabs.tsx")
const { TableWorkbench } = await load("components/works/inference-table/workbench.tsx")
const { TableResult } = await load("components/works/inference-table/result.tsx")
const { FileDrop } = await load("components/works/file-drop.tsx")
const { labelCounts } = await load("lib/works/table-infer/result.ts")
const { failureView } = await load("lib/register/prep-failure.ts")
const { registeredDatasetsOf, reusableDataset } = await load("lib/register/dataset-reuse.ts")
const { loadModelNames } = await load("lib/register/model-names.ts")

const byId = (id) => where((el) => el.props["data-testid"] === id)
const noop = () => {}
beforeEach(() => {
  fakeWindow()
  jobs.value = { upsertJob: noop, trackRequest: ({ run }) => run() }
})

/* ── 새 6: 학습 결과의 모델 이름 ── */
const view = { kind: "ready", bundle: true, aasx: true, register: "on", lines: [], offReason: null, registeredText: null, versionId: null, draft: { name: "catboost 학습 5", taskType: "Regression" } }

test("새 6: 모델 이름은 100자까지. 넘으면 까닭을 말하고 등록을 막는다", async () => {
  globalThis.fetch = async () => Response.json({ items: [] })
  const screen = mount(TrainRegister, { jobId: 5, view, onRegistered: noop })
  const type = async (value) => {
    screen.find(byId("train-register-name")).props.onChange({ target: { value } })
    await screen.settle()
    return { off: screen.find(byId("train-register")).props.disabled, said: screen.findAll(where((el) => el.type === "p")).some((p) => textOf(p).includes("100자 이내")) }
  }
  assert.deepEqual(await type("가".repeat(100)), { off: false, said: false })
  assert.deepEqual(await type("가".repeat(101)), { off: true, said: true })
  assert.deepEqual(await type(` ${"가".repeat(100)} `), { off: false, said: false }, "앞뒤 빈칸은 보내지 않으니 세지 않는다")
  screen.unmount()
})

test("새 6: 이미 있는 이름이면 알리되 막지 않는다. 목록을 못 읽으면 알림만 없다", async () => {
  const seen = async (answer) => {
    globalThis.fetch = async () => answer()
    const screen = mount(TrainRegister, { jobId: 5, view, onRegistered: noop })
    await screen.settle()
    const out = [!!screen.find(byId("train-register-same-name")), screen.find(byId("train-register")).props.disabled]
    screen.unmount()
    return out
  }
  assert.deepEqual(await seen(() => Response.json({ items: [{ name: "catboost 학습 5" }] })), [true, false])
  assert.deepEqual(await seen(() => Response.json({ items: [{ name: "다른 모델" }] })), [false, false])
  assert.deepEqual(await seen(() => new Response("", { status: 503 })), [false, false])
  assert.deepEqual(await loadModelNames(async () => { throw new Error("끊김") }), [])
})

/* ── 새 9: 분류 결과 요약 ── */
const draw = (predictions, classify) => textOf(h(TableResult, { fields: [], input: null, result: { prediction_count: predictions.length, predictions, execution_ms: null }, check: null, fileName: "r.csv", classify }))

test("새 9: 분류 답은 평균 · 분포 대신 값마다 개수를 보인다", () => {
  const shown = draw([{ y: 0 }, { y: 1 }, { y: 1 }], true)
  assert.match(shown, /예측 0 1개 예측 1 2개/)
  assert.doesNotMatch(shown, /평균|가장 작은 값|예측 분포/)
  assert.match(draw([0, 1, 1], false), /평균 0\.666667 가장 작은 값 0 가장 큰 값 1/, "회귀는 그대로")
  assert.match(draw([0.2, 0.9], true), /평균 0\.55/, "확률로 답하는 분류는 라벨이 아니라 그대로")
})

test("새 9: 1 · \"1\" · 1.0 은 같은 라벨. 글 라벨도 세고, 라벨이 아니거나 너무 많으면 세지 않는다", () => {
  assert.deepEqual(labelCounts([1, "1", "1.0", 10, 2]), [{ value: "1", count: 3 }, { value: "2", count: 1 }, { value: "10", count: 1 }])
  assert.deepEqual(labelCounts(["불량", "정상", "불량"]), [{ value: "불량", count: 2 }, { value: "정상", count: 1 }])
  assert.deepEqual(labelCounts([true, false, true]), [{ value: "false", count: 1 }, { value: "true", count: 2 }])
  assert.equal(labelCounts([[0.1, 0.9]]), null)
  assert.equal(labelCounts([0, null]), null)
  assert.equal(labelCounts(Array.from({ length: 21 }, (_, i) => i)), null)
  assert.equal(labelCounts([]), null)
})

/* ── 새 10: CSV 가 아닌 파일 ── */
test("새 10: CSV 가 아닌 파일을 고르면 「추론하기」 가 꺼지고 까닭이 단추 곁에 한 번 나온다. 앞서 고른 CSV 도 남지 않는다", async () => {
  globalThis.fetch = async () => Response.json({ ai_model_version_id: 5, prepare: null, serving: { state: "on", changed_at: null } })
  const table = { compositionId: 1, replay: null, spec: { ai_model_version_id: 5, prepared: true, features: [{ name: "x", dtype: "float" }], limits: null, output_contract: { outputs: [{ name: "y" }] } }, extra: { baseline: null, sampleCsv: null, answerCheck: false, expectedReadySeconds: null, note: null } }
  const screen = mount(TableWorkbench, { model: { id: "reg-5", task: "Regression" }, table, mode: "real" })
  const card = () => screen.find(TableInputCard).props
  const run = () => screen.find(where((el) => el.type === "button" && textOf(el).includes("추론하기"))).props
  const drop = async (act) => {
    const box = mount(TableInputCard, card())
    await act(box.find(FileDrop).props)
    await screen.settle()
    const alerts = box.findAll(where((el) => el.props.role === "alert")).length
    box.unmount()
    return alerts
  }
  card().onChange({ ...card().state, tab: "csv" })
  await screen.settle()
  const good = () => new File(["x\n1\n"], "good.csv")
  await drop((p) => p.onFiles([good()]))
  await screen.until(() => card().state.csv?.name === "good.csv", "CSV 읽기")
  assert.equal(run().disabled, false)

  const why = "이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요"
  assert.equal(await drop((p) => p.onReject([new File(["메모"], "in-ref.txt")], why)), 0, "입력 칸에서는 되풀이하지 않는다")
  assert.equal(run().disabled, true)
  assert.equal(card().prepared.ok, false, "앞서 고른 CSV 로 추론하지 않는다")
  assert.deepEqual(screen.findAll(where((el) => el.props.role === "alert")).map(textOf), [why])

  await drop((p) => p.onFiles([good()]))
  await screen.until(() => card().state.csv?.name === "good.csv", "다시 고르기")
  assert.equal(run().disabled, false, "맞는 파일로 바꾸면 다시 켜진다")

  await drop((p) => p.onFiles([{ name: "gone.csv", size: 1, text: async () => { throw new Error("사라짐") } }]))
  await screen.until(() => card().state.csv?.name === "gone.csv", "읽기 실패")
  assert.equal(run().disabled, true, "읽다 실패한 파일도 같은 길")
  screen.unmount()
})

/* ── 34번 일부: 등록일 ── */
test("34번: 데이터셋 등록일 · 버전 날짜는 우리 날짜다 — 서버 시간대가 UTC 여도, 다른 곳이어도 같다", () => {
  const code = `
    const { load } = await import("./scripts/screen-support.mjs")
    const { toDataset } = await load("lib/registry/catalog-adapter.ts")
    const days = ["2026-12-28T18:28:00+00:00", "2026-12-28T14:59:59Z", "2026-12-29T03:28:00+09:00", "2026-12-28T18:28:00.123456+00:00", "2026-12-28T23:00:00", "2026-12-28", null]
    const shown = days.map((at) => toDataset({ ai_dataset_id: 1, name: "d", task_type: null, file_format: null, split: null, version: null, created_at: at, versions: [{ version: "1.0", created_at: at, records: null }], license: null, description: null, source: null, source_license: null, records: null, label_classes: [], tags: [], storage_path: null, contact: {} }))
    console.log(JSON.stringify([shown.map((d) => d.createdAt), shown.map((d) => d.versions[0].date)]))`
  const want = ["2026-12-29", "2026-12-28", "2026-12-29", "2026-12-29", "2026-12-28", "2026-12-28", "—"]
  for (const TZ of ["UTC", "Asia/Seoul", "America/New_York"]) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: root, env: { ...process.env, TZ }, encoding: "utf8" })
    assert.deepEqual(JSON.parse(r.stdout || "null"), [want, want], `${TZ} ${r.stderr}`)
  }
})

/* ── 글 셋 ── */
test("25번: 묶음을 못 연 까닭을 깨진 zip 으로만 말하지 않고, 어떻게 묶는지 알려 준다", () => {
  const f = failureView("prep.bundle_unreadable")
  assert.match(f.problem, /모델 묶음이 아니거나/)
  assert.match(f.problem, /이름 · 자리 · 크기/)
  assert.match(f.todo, /entry\.py .*model 폴더/)
})

test("20번: 이미 등록한 Instance 안내가 화면에 없는 지우기를 시키지 않는다", async () => {
  const { HubTree } = await load("components/works/hub-pick/hub-tree.tsx")
  const shown = textOf(h(HubTree, { item: { instance_key: 1, name: "시험", contains: [], already_registered: true }, view: { kind: "loading" }, onRetry: noop, onContinue: noop }))
  assert.match(shown, /이미 등록된 Instance예요\. 이대로 등록하면 거절될 수 있어요\./)
  assert.doesNotMatch(shown, /지워|관리자/)
})

test("40번: 학습 설정 위쪽 「문제 종류」 도 우리말이 앞에 온다", async () => {
  const { ModelContract } = await load("components/deploy-engine/training/train-model-section.tsx")
  const shown = (problem_type) => textOf(h(ModelContract, { state: { kind: "ok", view: { trainable: true, algorithm: "catboost", problem_type, target: { name: "y" }, features: [], labels: null, reason: null } } }))
  assert.match(shown("binary_classification"), /문제 종류: 이진 분류 \(binary_classification\)/)
  assert.match(shown(null), /문제 종류: 정보 없음/)
})

/* ── 새 2: 같은 주소가 두 줄일 때 ── */
test("새 2: 같은 주소가 두 줄이면 화면도 서비스처럼 번호가 작은 것을 고른다", () => {
  const row = (id, name) => ({ ai_dataset_id: id, product_aas_identifier: "urn:d", name, version_count: 1 })
  assert.equal(reusableDataset(registeredDatasetsOf({ items: [row(12, "나중"), row(3, "먼저")] }), "urn:d").name, "먼저")
})
