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
  const lines = [line(1, "준비", "engine"), line(2, "0: learn: 0.5"), line(3, "ValueError: 빈 칸")]
  const props = { lines, dropped: 0, testIdPrefix: "t", ariaLabel: "줄" }
  const out = html(h(OutputLinesView, props))
  const rows = [...out.matchAll(/<li [^>]*class="([^"]*)"[^>]*>(.*?)<\/li>/g)].map((m) => [/red/.test(m[1]), m[2].replace(/<[^>]+>/g, "|").split("|").filter(Boolean)])
  assert.deepEqual(rows.map((r) => [r[0], r[1][0], r[1][2]]), [[false, "1", "준비"], [false, "2", "0: learn: 0.5"], [true, "3", "ValueError: 빈 칸"]])
  const many = Array.from({ length: 201 }, (_, i) => line(i + 1, `글${i}`))
  assert.match(html(h(OutputLinesView, { ...props, lines: many })), />201<\/span>/, "묶음이 바뀌어도 번호가 이어진다")
  for (const t of ["Traceback (most recent call last):", "  pandas.errors.ParserError: x", "[ERROR] 저장 실패", "입력 오류: 열 없음", "KeyError"]) assert.ok(L.isErrorLine(line(1, t)), t)
  for (const t of ["error: 0.12", "RMSE error 3", "0 errors", "best MeanErrorRate"]) assert.ok(!L.isErrorLine(line(1, t)), t)
  assert.match(L.plainText(lines, 0), /^\d\d:\d\d:\d\d 준비\n/)
  assert.doesNotMatch(out, /break-all/, "낱말 중간에서 꺾지 않는다")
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

const fullReport = {
  run: { train_run_id: 8, status: "succeeded", elapsed_seconds: 71.2, worker_id: "w-1" },
  recipe: {}, container: null, log: null, events: [], model_file: { found_by: "real", file_state: "present", file_name: "model.cbm", size_bytes: 10 },
  result: { validation_verdict: "not_set", bundle_storage_object_id: 25, aasx_storage_object_id: 26, primary_metric_name: "rmse", primary_metric_value: 0.00882, input_row_count: 8265, metrics: { r2: 0.0725, mae: 0.0024, mse: 0.1, rmse: 0.00882 } },
}

test("학습 결과 요약: 대표 지표 먼저 셋까지 · 데이터 줄 수 · 걸린 시간만, 결과가 없으면 없음", async () => {
  const { resultSummary } = await load("lib/training/result-summary.ts")
  assert.deepEqual(resultSummary(fullReport).map((r) => [r.key, r.value]), [["metric-rmse", "0.0088"], ["metric-r2", "0.0725"], ["metric-mae", "0.0024"], ["rows", "8,265줄"], ["elapsed", "1분 11초"]])
  assert.equal(resultSummary(fullReport)[0].full, "0.00882")
  assert.deepEqual(resultSummary({ ...fullReport, result: null }), [])
})

const serveJob = () => {
  globalThis.fetch = async (url) => {
    const body = String(url).endsWith("/report") ? fullReport : { job_id: 8, kind: "train", status: "succeeded" }
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
  }
}

test("칸 표는 사용자 결과 화면에 없고 관리 상세에 있다", async () => {
  serveJob()
  globalThis.EventSource = class { addEventListener() {} removeEventListener() {} close() {} }
  const { TrainResultPanel } = await load(`${T}/train-result-panel.tsx`)
  const { TrainJobDetail } = await load("components/admin/train-job-detail.tsx")
  const { TrainResultRows } = await load(`${T}/train-result-rows.tsx`)
  const { TrainResultSummary } = await load(`${T}/train-result-summary.tsx`)
  const user = mount(TrainResultPanel, { jobId: 8, status: "succeeded" })
  await user.until(() => user.find(TrainResultSummary), "요약")
  assert.ok(!user.find(TrainResultRows))
  const { TrainArtifacts } = await load(`${T}/train-artifacts.tsx`)
  const shown = [user.find(byId("train-result-slot")), h(TrainArtifacts, user.find(TrainArtifacts).props)].map(textOf).join(" ")
  assert.doesNotMatch(shown, /합격|기준을 정하지|기준 없이/, "합격 판정 줄이 없다")
  user.unmount()
  const admin = mount(TrainJobDetail, { jobId: 8 })
  const rows = await admin.until(() => admin.find(TrainResultRows), "칸 표")
  const text = textOf(h(TrainResultRows, rows.props))
  for (const word of ["요청 설정", "컨테이너", "worker_id", "w-1", "validation_verdict", "primary_metric_value"]) assert.ok(text.includes(word), word)
  admin.unmount()
})

test("관리 작업 대기열: 학습 줄만 상세로 이어진다", async () => {
  const item = (kind, job_id) => ({ kind, job_id, status: "succeeded", ai_model_version_id: null, queue_position: null, created_at: "2026-01-02T03:04:05Z" })
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [item("train", 8), item("inference", 9)], next_before: null }), { status: 200, headers: { "content-type": "application/json" } })
  const { JobQueue } = await load("components/admin/job-queue.tsx")
  const { AdminReviewsProvider } = await load("components/admin/admin-reviews.tsx")
  const provider = mount(AdminReviewsProvider, { children: null })
  const context = provider.find(where((el) => el.props.value !== undefined))
  context.type._currentValue = context.props.value
  const view = mount(JobQueue, {})
  const link = await view.until(() => view.find(byId("job-detail-train-8")), "학습 줄 상세")
  assert.equal(link.props.href, "/admin/jobs/train/8")
  assert.ok(view.find(byId("job-row-inference-9")))
  assert.ok(!view.find(byId("job-detail-inference-9")))
  view.unmount()
  provider.unmount()
})

test("합격 기준에 못 미친 학습은 판정 줄 없이 등록 자리에서만 까닭을 말한다", async () => {
  const { registerView } = await load("lib/training/register-view.ts")
  const view = registerView({ ...fullReport, result: { ...fullReport.result, validation_verdict: "below_threshold" } }, "succeeded")
  assert.deepEqual([view.register, view.lines.some((l) => l.includes("합격"))], ["off", false])
  assert.match(view.offReason, /합격 기준 미달/)
})

test("학습 로그: 가운데가 생략된 긴 로그에서도 줄 번호가 실제 몇 번째 줄인지 말한다", async () => {
  const { OutputLinesView } = await load("components/deploy-engine/jobs/output-lines-view.tsx")
  const line = (seq, text, origin = "container") => ({ seq, at: "2026-01-02T03:04:05Z", attempt: 1, origin, text })
  // 앞 두 줄 · 생략 줄(순번 3) · 순번 4~6(실제 3~5번째 줄)은 지워짐 · 실제 6 · 7번째 줄
  const lines = [line(1, "1째"), line(2, "2째"), line(3, "── 가운데 3 줄 생략 ──", "engine"), line(7, "6째"), line(8, "7째")]
  const out = html(h(OutputLinesView, { lines, dropped: 3, testIdPrefix: "t", ariaLabel: "줄" }))
  const rows = [...out.matchAll(/<li [^>]*>(.*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, "|").split("|").filter(Boolean))
  assert.deepEqual(rows.map((r) => (r.length === 1 ? r[0] : [r[0], r[2]])), [["1", "1째"], ["2", "2째"], "가운데 3줄 생략", ["6", "6째"], ["7", "7째"]])
})
