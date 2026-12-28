// 등록 4단계 · 결과: 견본 등록 기록 · 상태 · 오류 글 · 떠나기 경고. 의존 없음:  node --test scripts/register-result.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/link") return { url: pathToFileURL(require.resolve(spec)).href, shortCircuit: true }
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith("file:") && url.endsWith(".tsx")) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const { sample } = await load("lib/data-source/sample.ts")
const { resultView } = await load("lib/register/result-view.ts")
const { errorView, ERROR_WORDS, UNKNOWN_ERROR } = await load("lib/register/error-words.ts")
const { leaveWarning } = await load("lib/register/leave-warning.ts")
const { ResultPanel } = await load("components/works/register-review/result-panel.tsx")

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const html = (view, props = {}) => renderToStaticMarkup(React.createElement(ResultPanel, { view, ...props }))

let key = 70_000
const ask = (title, hubInstanceKey = ++key) => ({
  values: {
    header: {
      fileName: "m.zip",
      hubInstanceKey,
      modelName: title,
      taskType: "Regression",
      pythonVersion: "3.11",
      inferenceFields: {},
      datasetTitle: "시험 데이터",
      modelSummary: "개요",
      modelKeywords: ["검사"],
      visibility: "공개",
      datasetDetailType: "",
      baseModel: "",
    },
    datasetCard: { summary: "개요", keywords: ["검사"], visibility: "public" },
  },
  datasetFile: null,
})
async function registered(title, hubInstanceKey) {
  const answer = await sample.register(ask(title, hubInstanceKey))
  assert.equal(answer.ok, true, title)
  return answer.data
}
const reread = async (view) => (await sample.registration(view.registered.ai_model_version_id)).data.view

test("그냥 등록하면 준비 중이고, 번호로 다시 읽어도 같은 답이다 — 읽을 때마다 나아가지 않는다", async () => {
  const view = await registered("치수 예측")
  assert.equal(resultView(view).state, "preparing")
  assert.deepEqual(await reread(view), view)
  assert.deepEqual(await reread(view), view)
  assert.match(text(html(view)), /등록 완료.*등록했어요\. 추론 준비 중이에요/)
  assert.doesNotMatch(html(view), /animate-spin|role="progressbar"|파일 바꿔 다시 등록/)
})

test("추론 가능: 머리 글 · Hub 첨부 줄 · 학습 데이터셋 이어짐 · 찾아보기 링크", async () => {
  const view = await registered("치수 예측 추론 가능")
  const r = resultView(view)
  assert.equal(r.state, "ready")
  assert.deepEqual(r.facts.map((f) => f.label), ["모델", "데이터셋", "AI 페어 공개 범위", "Hub 첨부", "못 담은 까닭", "학습 데이터셋"])
  const seen = text(html(view))
  for (const line of ["등록했어요. 추론할 수 있어요", "2건 · 못 담은 1건", "Hub 파일에 없음 1", "학습 데이터셋으로 이어짐", "시험 데이터 · 새로 등록했어요", "공개"]) assert.ok(seen.includes(line), line)
  assert.match(html(view), /href="\/pairs"/)
})

test("확인 필요: 엔진이 본 값이 ver2 표에 서고, 「수정하기」 는 꺼져 있고, 다시 등록 길이 있다. 잇기 실패 까닭도 사람 말이다", async () => {
  const view = await registered("치수 예측 어긋남")
  const r = resultView(view)
  assert.equal(r.state, "conflict")
  assert.deepEqual(r.conflicts, [{ item: "출력 이름", aas: "predicted", actual: "y" }])
  const out = html(view, { onReplace: () => {} })
  assert.match(out, /<button[^>]*disabled=""[^>]*>.*?수정하기/)
  assert.match(text(out), /값을 고쳐 저장하는 길은 아직 없어요\. 파일을 바꿔 다시 등록해 주세요\./)
  assert.match(out, /<button[^>]*>.*?파일 바꿔 다시 등록/)
  assert.match(text(out), /타깃 열이 정해지지 않아 학습 데이터셋으로 잇지 않았습니다\./)
})

test("준비 실패: 등록은 저장됐다고 말하고, 까닭은 사람 말이고, code 는 화면에 없다", async () => {
  const view = await registered("치수 예측 준비 실패")
  assert.equal(resultView(view).state, "failed")
  const out = html(view)
  assert.match(text(out), /등록했어요\. 추론 준비를 시작하지 못했어요 이 묶음은 띄울 수 없습니다\. 모델과 데이터셋의 등록은 저장됐어요\./)
  assert.doesNotMatch(out, /prep\.|cannot_launch/)
  assert.match(out, /href="\/register"[^>]*>.*?파일 바꿔 다시 등록/)
})

test("아직 추론할 수 없음: 모자란 것은 할 일 문장으로, 같은 문장은 한 번", async () => {
  const view = { ...(await registered("치수 예측")), readiness: { state: "blocked", conflicts: null, missing: [{ what: "input_contract.features", fill: "file" }, { what: "weights_hash", fill: "file" }, { what: "latency_p95", fill: "engine" }] } }
  const r = resultView(view)
  assert.equal(r.state, "blocked")
  assert.deepEqual(r.todo, ["파일을 고쳐 다시 올려야 하는 것이 있어요.", "AI 엔진이 직접 확인해야 하는 값이 있어요. 지금 하실 일은 없어요."])
  assert.doesNotMatch(html(view), /input_contract|weights_hash|latency_p95/)
})

test("준비를 못 마친 등록은 새 등록이 대신하고, 두 화면이 서로를 말한다", async () => {
  const hubKey = ++key
  const old = await registered("첫 판 준비 실패", hubKey)
  const fresh = await registered("둘째 판", hubKey)
  const oldId = old.registered.ai_model_version_id
  const freshId = fresh.registered.ai_model_version_id
  assert.equal(fresh.supersedes, oldId)
  assert.match(text(html(fresh)), new RegExp(`앞서 등록한 버전 ${oldId}을 이 등록이 대신했어요`))
  const after = await reread(old)
  assert.equal(after.supersededBy, freshId)
  const out = html(after)
  assert.match(text(out), /이 버전은 새 등록이 대신했어요\./)
  assert.match(out, new RegExp(`href="/register/result/${freshId}"`))
  assert.doesNotMatch(out, /파일 바꿔 다시 등록/)
})

test("출력 이름이 하나도 안 겹쳐 「다른 모델」 로 잠긴 등록도 새 등록이 대신한다", async () => {
  const hubKey = ++key
  const old = await registered("첫 판 어긋남", hubKey)
  assert.equal((await registered("둘째 판", hubKey)).supersedes, old.registered.ai_model_version_id)
})

test("409: 준비 중이거나 추론 가능한 항목을 한 번 더 등록하면 등록되지 않고, 글에는 번호도 code 도 없다", async () => {
  for (const title of ["치수 예측", "치수 예측 추론 가능"]) {
    const hubKey = ++key
    await registered(title, hubKey)
    const again = await sample.register(ask(title, hubKey))
    assert.equal(again.ok, false)
    assert.equal(again.error.status, 409)
    assert.deepEqual(errorView(again.error), { text: "이 Model Hub 항목은 이미 등록되어 있어요.", action: { kind: "pick" } })
  }
})

test("고치러 갈 칸: 파일이 크면 모델 파일, 데이터셋을 못 올렸으면 데이터셋 파일", async () => {
  const big = await sample.register(ask("치수 예측 파일 큼"))
  assert.deepEqual(errorView(big.error).action, { kind: "fix", field: "model.file" })
  assert.deepEqual(errorView({ code: "registration.dataset_file_not_uploaded" }).action, { kind: "fix", field: "dataset.file" })
})

test("오류 표의 어느 문장에도 code 가 없고, 모르는 code 는 code 도 message 도 아닌 일반 문장이다", () => {
  for (const [code, view] of Object.entries(ERROR_WORDS)) {
    assert.doesNotMatch(view.text, /[a-z]+[._][a-z_]+/, code)
    assert.doesNotMatch(view.text, /\(|\)/, code)
  }
  assert.deepEqual(errorView({ code: "registration.brand_new", message: "psycopg.OperationalError" }), UNKNOWN_ERROR)
  assert.deepEqual(errorView({ code: "toString" }), UNKNOWN_ERROR)
  assert.equal(UNKNOWN_ERROR.text, "등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.")
})

test("모르는 낱말은 어디서 와도 화면에 새지 않는다: 준비 code · 어긋남 열쇠 · 채울 사람 · 알림 · 못 담은 까닭 · 잇기 까닭", async () => {
  const base = await registered("치수 예측")
  const view = {
    ...base,
    registered: {
      ...base.registered,
      hub_attachments: { packed: 0, unmatched: 2, unmatched_reasons: { zz_reason: 2 } },
      dataset: { ...base.registered.dataset, notes: ["zz_note", "annotation_too_large"] },
    },
    readiness: { state: "zz_state", conflicts: { zz_key: { zz_inner: 1 } }, missing: [{ what: "zz_what", fill: "zz_fill" }] },
    trainingDataset: { state: "not_linked", reason: "zz_why" },
  }
  const out = text(html(view))
  assert.doesNotMatch(out, /zz_/)
  for (const line of ["그 밖의 값", "AI 엔진이 더 확인해야 하는 것이 있어요.", "그 밖의 까닭 2", "첨부 표가 너무 커서 읽지 않았습니다", "학습 데이터셋으로 잇지 않았습니다."]) assert.ok(out.includes(line), line)
  const failed = { ...base, registered: { ...base.registered, prepare_error: { code: "zz_code", status: 500 } } }
  assert.match(resultView(failed).detail, /^까닭을 아직 알 수 없어요\./)
  assert.doesNotMatch(html(failed), /zz_/)
})

test("답에 없는 값의 줄은 만들지 않는다", async () => {
  const base = await registered("치수 예측")
  const bare = { ...base, visibility: null, note: null, registered: { ...base.registered, dataset: { ...base.registered.dataset, name: "" } } }
  assert.deepEqual(resultView(bare).facts.map((f) => f.label), ["모델"])
})

test("견본 등록의 번호로 모델 상세 · 짝 상세 링크를 만들지 않는다", async () => {
  for (const title of ["치수 예측", "치수 예측 추론 가능", "치수 예측 어긋남", "치수 예측 준비 실패"]) {
    const out = html(await registered(title), { address: "/register/result/1" })
    assert.doesNotMatch(out, /href="\/(models|datasets|pairs)\//, title)
  }
})

test("없는 번호는 없다고 답하고, 실제 자료 쪽에는 등록하는 길은 없고 읽는 길만 있다", async () => {
  assert.equal((await sample.registration(1)).data.view, null)
  assert.match((await sample.registration(1)).data.note, /다시 켜면 없어져요/)
  const { real } = await load("lib/data-source/real.ts")
  assert.equal(real.register, undefined)
  assert.equal(typeof real.registration, "function")
})

test("떠나기 경고는 요청이 나가 있는 동안만 걸리고, 끝나면 풀린다", () => {
  const listeners = new Map()
  const target = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type)
    },
  }
  leaveWarning(target, false)()
  assert.deepEqual([...listeners.keys()], [])
  const off = leaveWarning(target, true)
  assert.deepEqual([...listeners.keys()], ["beforeunload"])
  let prevented = false
  listeners.get("beforeunload")({ preventDefault: () => (prevented = true) })
  assert.equal(prevented, true)
  off()
  assert.deepEqual([...listeners.keys()], [])
})
