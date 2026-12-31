// 추론 화면(검수 회차 2 의 17 · 44 · 45번). 값은 모두 지어낸 것.
import assert from "node:assert/strict"
import { test } from "node:test"

import { h, html, load, textOf } from "./screen-support.mjs"


const { TableResult } = await load("components/works/inference-table/result.tsx")
const { TableInputCard } = await load("components/works/inference-table/input-tabs.tsx")
const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
const { SeriesInference } = await load("components/works/inference-series-direct.tsx")
const { Inference } = await load("components/works/inference.tsx")
const { idleView } = await load("lib/works/table-infer/run.ts")
const { inferenceView } = await load("lib/works/inference-entry.ts")
const { inferenceEntryOf } = await load("lib/data-source/real/inference.ts")
const { fakeFetch, readyContract, registration, setEnv } = await import("./real-support.mjs")

const fields = [{ name: "sample_a", dtype: "float" }]
const draw = ({ answers = [1, 1], check = "off", ms = 61 } = {}) =>
  textOf(h(TableResult, {
    fields, check, classify: true, answerColumn: "sample_y", fileName: "r.csv",
    input: { rows: [{ sample_a: 1 }, { sample_a: 2 }], answers, outOfRange: [], file: null },
    result: { predictions: [1, 0], prediction_count: 2, execution_ms: ms },
  }))

test("17번: 정답과 맞댄 수가 있으면 「대조 안 함」 이 없고, 없으면 무엇을 대조하지 않았는지 적는다", () => {
  assert.match(draw(), /정답과 비교 \(2줄\)/)
  assert.doesNotMatch(draw(), /대조 안 함/)
  assert.match(draw({ answers: null }), /등록 예시 답과 대조 안 함/)
})

test("44번: 처리 시간을 모르면 그 말을 하지 않는다", () => {
  assert.match(draw(), /처리 시간 61ms/)
  assert.doesNotMatch(draw({ ms: null }), /처리 시간/)
})

const card = (prepared) =>
  textOf(h(TableInputCard, {
    fields, prepared, attempted: false, baseline: null, sampleCsv: null, answerColumn: null, templateName: "t.csv", disabled: false, onChange() {},
    state: { tab: "direct", rows: [{ sample_a: "" }], jsonText: "[]", csv: null },
  }))

test("44번: 큰 추론으로 넘어간다는 말에는 보내는 크기를 붙이지 않는다", () => {
  const text = card({ ok: true, input: { rows: [], outOfRange: [], answers: null, file: null, bytes: 1_478_656, route: "job" } })
  assert.match(text, /보낼 양이 많아 큰 추론으로 넘어가요/)
  assert.doesNotMatch(text, /MB|KB/)
})

test("45번: 학습 범위를 모르면 말하지 않고, 엔진 로그 · 추론 불가 글은 쓰는 사람의 말이다", async () => {
  assert.doesNotMatch(card({ ok: false, reason: "" }), /학습 범위/)
  const step = { id: "answer", label: "답 받음", status: "done", startedAt: 0, took: 100, note: null }
  const progress = textOf(h(TableRunProgress, { view: { ...idleView, phase: "done", log: [step], startedAt: 0, finishedAt: 100 }, now: null, expectedSeconds: null }))
  assert.match(progress, /바로 답받는 추론은 단계별 시각만 보여요/)
  assert.doesNotMatch(progress, /엔진 로그/)
  const reason = inferenceView({ state: "no_contract", missing: 0, source: "engine", detail: "모델 올리기에 실패했어요." }).reason
  assert.equal(reason, "지금은 추론할 수 없어요 — 모델 올리기에 실패했어요.")
  setEnv()
  const f = fakeFetch({ "/model-registrations/5": registration(), "/model-versions/5/input-contract": { ...readyContract(), prepared: false, features: null }, "/model-versions/5": { prepare: { status: "failed", error: { code: "prep.zz_made_up" } } } })
  try {
    assert.equal((await inferenceEntryOf(5)).detail, "모델 올리기에 실패했어요.")
  } finally {
    f.restore()
  }
})

test("45번: 시계열 직접 입력에서 학습 범위를 모르면 「학습 범위 아직 없음」 을 적지 않는다", async () => {
  const channel = { name: "sample_ch", label: "지어낸 채널", unit: "u", required: true, range: null }
  const text = textOf(h(SeriesInference, { model: { id: "reg-1", name: "m", task: "Classification", outputs: [] }, spec: { kind: "timeseries", channels: [channel], faultLabels: [], threshold: { value: 0.5 }, windowLength: 1, tensorShape: "-" }, demo: { presets: [], baselines: {}, faultRules: { byChannel: {}, otherwise: "" }, faultWords: {} } }))

  assert.match(text, /지어낸 채널/)
  assert.doesNotMatch(text, /학습 범위/)
})

test("45번: 추론할 수 없는 화면의 까닭은 오류 색이다", async () => {
  const out = html(h(Inference, { model: { id: "reg-1", name: "m", task: "Classification", dataType: "정형 데이터", inputs: [], outputs: [], supportedEnv: [], outputFormat: "" }, dataset: null, entry: { state: "no_contract", missing: 0, source: "engine", detail: "지어낸 까닭." }, detailHref: null, demo: null, table: null, runtime: null }))
  assert.match(out, /<p class="text-\[15px\] text-destructive">지금은 추론할 수 없어요 — 지어낸 까닭\.<\/p>/)
})
