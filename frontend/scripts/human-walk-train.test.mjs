// 사람 손 테스트에서 고친 학습 화면(카드 0380 · 12-29).  node --test scripts/human-walk-train.test.mjs
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"

import { mount, where } from "./hook-runner.mjs"
import { fakeWindow, h, html, jobs, load, textOf } from "./screen-support.mjs"

const T = "components/deploy-engine/training"
const noop = () => {}
const byId = (id) => where((el) => el.props["data-testid"] === id)
beforeEach(() => {
  fakeWindow()
  jobs.value = { upsertJob: noop }
})

const contract = (over = {}) => ({ trainable: true, reason: null, algorithm: "catboost", problem_type: "regression", target: { name: "y", labels: null }, features: [{ name: "a", dtype: "float" }, { name: "b", dtype: "int" }], provenance: "real", params: [], ...over })

test("학습 정보 카드: 이름표와 값으로 보이고, 학습 가능 여부는 배지 하나 · 입력 칸 모양이 없다", async () => {
  const { ModelContract } = await load(`${T}/train-model-section.tsx`)
  const ok = html(h(ModelContract, { state: { kind: "ok", view: contract() } }))
  assert.match(ok, /<dt[^>]*>알고리즘<\/dt><dd[^>]*>catboost<\/dd>/)
  assert.match(ok, /<dt[^>]*>정답 열<\/dt><dd[^>]*>y<\/dd>/)
  assert.equal(ok.split("학습할 수 있습니다").length - 1, 1)
  assert.equal(ok.match(/data-testid="train-contract-feature"/g).length, 2)
  assert.doesNotMatch(ok, /<input|border-input|분류 값/, "분류 값은 분류 모델에만")
  const no = textOf(h(ModelContract, { state: { kind: "ok", view: contract({ trainable: false, reason: "not_tabular", target: { name: "y", labels: ["양품", "불량"] } }) } }))
  assert.match(no, /학습할 수 없습니다/)
  assert.match(no, /표 형식 모델만 학습할 수 있습니다/)
  assert.match(no, /분류 값 양품 · 불량/)
})

test("학습 설정: 학습률 · L2 정규화 · 난수 고정값 · GPU 수 · 통과 기준은 화면에 없고, 기본값으로 보낸다", async () => {
  const S = await load(`${T}/train-settings-fields.tsx`)
  const { EMPTY_FORM, formFromContract } = await load("lib/training/form-defaults.ts")
  const { buildTrainRunBody } = await load("lib/training/request-body.ts")
  const params = [["iterations", "int", 500], ["learning_rate", "float", 0.05], ["l2_leaf_reg", "float", 3]].map(([name, type, value]) => ({ name, type, default: value, minimum: 0, maximum: 10000 }))
  const locked = { versionId: 4, algorithm: "catboost", problemType: "regression", target: "y", params }
  const list = { algorithms: [], metrics: { regression: [{ name: "rmse", higher_is_better: false }] }, split_methods: ["random"] }
  const form = formFromContract(locked, list, { ...EMPTY_FORM, composition: "1", dataset: "2" })
  const draw = (errors) => textOf(h("div", null, h(S.ParamFields, { form, set: noop, errors, params }), h(S.SplitFields, { form, set: noop, errors, list })))
  const shown = draw({})
  assert.match(shown, /반복 횟수 \(iterations\)/)
  assert.match(shown, /학습 비율/)
  assert.doesNotMatch(shown, /learning_rate|l2_leaf_reg|난수|GPU|통과 기준/)
  assert.match(draw({ "param:learning_rate": "범위 밖" }), /learning_rate.*범위 밖/, "기본값이 걸리면 까닭이 보인다")
  const { body } = buildTrainRunBody(form, locked, list.metrics.regression)
  assert.deepEqual([body.hyperparameters, body.split.random_seed, body.requested_gpus, body.validation], [{}, 42, 0, null])
})

test("학습 6단계 화면이 통과 기준 칸을 그리지 않는다", async () => {
  const { readFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const { root } = await import("./screen-support.mjs")
  assert.doesNotMatch(readFileSync(join(root, T, "live-train-run.tsx"), "utf8"), /ValidationFields|통과 기준/)
})

test("받기: 묶음 단추 하나뿐이고 AASX 받기 · 같은 이름의 소제목이 없다", async () => {
  const { TrainArtifacts } = await load(`${T}/train-artifacts.tsx`)
  const view = { kind: "ready", bundle: true, aasx: true, lines: ["안내"] }
  const out = html(h(TrainArtifacts, { jobId: 3, view }))
  assert.deepEqual([...out.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]), [["/api/deploy-engine/train-runs/3/artifacts/bundle", "모델 묶음 받기 (zip)"]])
  assert.equal(out.split("묶음 받기").length - 1, 1)
  assert.doesNotMatch(out, /AASX/)
  assert.doesNotMatch(html(h(TrainArtifacts, { jobId: 3, view: { ...view, bundle: false } })), /<a /)
})

test("학습 로그: 줄 번호 · 시각 · 글을 나란히 보이고, 오류 줄만 붉게 · 크게 보기로 높이가 는다", async () => {
  const { OutputLinesView } = await load("components/deploy-engine/jobs/output-lines-view.tsx")
  const L = await load("lib/training/output-lines.ts")
  const line = (seq, text, origin = "container") => ({ seq, at: "2026-01-02T03:04:05Z", attempt: 1, origin, text })
  const lines = [line(4, "준비", "engine"), line(7, "0: learn: 0.5"), line(9, "ValueError: 빈 칸")]
  const props = { lines, dropped: 0, testIdPrefix: "t", ariaLabel: "줄" }
  const out = html(h(OutputLinesView, props))
  const rows = [...out.matchAll(/<li [^>]*class="([^"]*)"[^>]*>(.*?)<\/li>/g)].map((m) => [/red/.test(m[1]), m[2].replace(/<[^>]+>/g, "|").split("|").filter(Boolean)])
  assert.deepEqual(rows.map((r) => [r[0], r[1][0], r[1][2]]), [[false, "1", "준비"], [false, "2", "0: learn: 0.5"], [true, "3", "ValueError: 빈 칸"]])
  const many = Array.from({ length: 201 }, (_, i) => line(i + 1, `글${i}`))
  assert.match(html(h(OutputLinesView, { ...props, lines: many })), />201<\/span>/, "묶음이 바뀌어도 번호가 이어진다")
  for (const t of ["Traceback (most recent call last):", "  pandas.errors.ParserError: x", "[ERROR] 저장 실패", "입력 오류: 열 없음", "KeyError"]) assert.ok(L.isErrorLine(line(1, t)), t)
  for (const t of ["error: 0.12", "RMSE error 3", "0 errors", "best MeanErrorRate"]) assert.ok(!L.isErrorLine(line(1, t)), t)
  assert.match(L.plainText(lines, 0), /^\d\d:\d\d:\d\d 준비\n/)
  globalThis.requestAnimationFrame = () => 0
  globalThis.cancelAnimationFrame = noop
  const view = mount(OutputLinesView, props)
  const size = () => view.find(byId("t-size")).props
  assert.equal(size().children, "크게 보기")
  assert.match(view.find(byId("t-lines")).props.className, /max-h-96/)
  size().onClick()
  await view.settle()
  assert.equal(size().children, "작게 보기")
  assert.match(view.find(byId("t-lines")).props.className, /80vh/)
  view.unmount()
})

test("학습 로그 칸은 처음부터 펼쳐져 있다", async () => {
  const { TrainOutput } = await load(`${T}/train-output.tsx`)
  assert.match(html(h(TrainOutput, { jobId: 1 })), /^<details [^>]*open=""/)
})
