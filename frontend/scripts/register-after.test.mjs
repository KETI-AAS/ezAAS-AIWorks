// 등록한 뒤: 준비 잡 지켜보기 · 단계 띠 · 준비 로그 · 실패를 사람 말로 · 다시 준비 · 결과 주소. 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/register-after.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, fakeFetch, registration, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams('')"), shortCircuit: true }
    if (spec === "next/link" || spec === "next/image") return next(`${spec}.js`, context)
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
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

const watch = await load("lib/register/prep-watch.ts")
const { resultView } = await load("lib/register/result-view.ts")
const { failureView, NO_DETAIL_LINE, SAME_RESULT_LINE } = await load("lib/register/prep-failure.ts")
const { isTransientPrepFailure, detailWords } = await load("lib/register/reprepare.ts")
const { ResultPanel } = await load("components/works/register-review/result-panel.tsx")
const { LiveResult } = await load("components/works/register-review/live-result.tsx")
const { sample } = await load("lib/data-source/sample.ts")

const job = (over = {}) => ({ job_id: 22, status: "running", error: null, queue_position: null, attempt: 1, max_attempts: 3, ...over })
const failedJob = (code, extra = {}) => job({ status: "failed", error: { code, message: "엔진 글", ...extra } })
const version = (over = {}) => ({ ai_model_version_id: 5, prepare: { job_id: 22, status: "succeeded", error: null }, readiness: { state: "ready", missing: null, conflicts: null }, review: null, serving: { state: "off", desired_state: "off", changed_at: null }, ...over })
const states = (strip) => strip.stages.map((s) => s.state)

let key = 91_000
async function registered(title = "치수 예측") {
  const answer = await sample.register({
    values: {
      header: { fileName: "m.zip", hubInstanceKey: ++key, modelName: title, taskType: "Regression", pythonVersion: "3.11", inferenceFields: {}, datasetTitle: "시험 데이터", modelSummary: "개요", modelKeywords: ["검사"], visibility: "공개", datasetDetailType: "", baseModel: "" },
      datasetCard: { summary: "개요", keywords: ["검사"], visibility: "public" },
    },
    datasetFile: null,
  })
  assert.equal(answer.ok, true)
  return answer.data
}
const html = (view, props = {}) => renderToStaticMarkup(React.createElement(ResultPanel, { view, ...props }))
const live = (j, extra = {}) => ({ job: j, version: null, lastOrigin: null, ...extra })

// ---- 상태 · 순번 ------------------------------------------------------------------

test("준비 상태 다섯: 기다림 · 진행 중 · 성공 · 실패 · 확인 필요 — 잡이 아직 없으면 기다림", () => {
  assert.equal(watch.phaseOf(null), "waiting")
  assert.equal(watch.phaseOf(job({ status: "queued" })), "waiting")
  assert.equal(watch.phaseOf(job()), "running")
  assert.equal(watch.phaseOf(job({ status: "succeeded" })), "succeeded")
  assert.equal(watch.phaseOf(failedJob("prep.build_failed")), "failed")
  assert.equal(watch.phaseOf(failedJob("prep.needs_review")), "review")
  for (const [phase, settled] of [["waiting", false], ["running", false], ["succeeded", true], ["failed", true], ["review", true]]) assert.equal(watch.isSettled(phase), settled, phase)
})

test("순번 한 줄: 기다리는 잡에만 몇 번째, 둘째 시도부터 시도 횟수", () => {
  assert.equal(watch.queueLine(job({ status: "queued", queue_position: 3 })), "대기 3번째")
  assert.equal(watch.queueLine(job({ status: "running", queue_position: 3 })), null)
  assert.equal(watch.queueLine(job({ status: "running", attempt: 2, max_attempts: 3 })), "2번째 시도 (최대 3)")
  assert.equal(watch.queueLine(job({ status: "queued", queue_position: 2, attempt: 2, max_attempts: 3 })), "대기 2번째 · 2번째 시도 (최대 3)")
  assert.equal(watch.queueLine(job({ status: "queued", queue_position: 0 })), null)
  assert.equal(watch.queueLine(null), null)
})

// ---- 단계 띠 ----------------------------------------------------------------------

test("단계 띠: 이름 다섯과 순서, 도는 중에는 로그 출처로 지금 단계를 짐작하고 짐작임을 알린다", () => {
  const names = watch.STAGES.map((s) => s.name)
  assert.deepEqual(names, ["검사 (Scan)", "맞대기 (Match)", "이미지 짓기 (Build)", "시험 실행 (Trial)", "출력 확인 (Output check)"])
  assert.deepEqual(states(watch.stageStrip("waiting", null, null)), ["pending", "pending", "pending", "pending", "pending"])
  assert.deepEqual(states(watch.stageStrip("running", job(), "build")), ["done", "done", "current", "pending", "pending"])
  assert.deepEqual(states(watch.stageStrip("running", job(), "trial")), ["done", "done", "done", "current", "pending"])
  const unknown = watch.stageStrip("running", job(), null)
  assert.deepEqual(states(unknown), ["current", "pending", "pending", "pending", "pending"])
  assert.equal(unknown.known, false)
  assert.equal(watch.stageStrip("running", job(), "trial").known, true)
  assert.deepEqual(states(watch.stageStrip("succeeded", job({ status: "succeeded" }), "trial")), ["done", "done", "done", "done", "done"])
})

test("단계 띠: 실패 코드가 멈춘 단계를 가리키고, 모르는 코드는 어느 단계인지 모른다고 한다", () => {
  const at = (code) => states(watch.stageStrip("failed", failedJob(code), null))
  assert.deepEqual(at("prep.scan_malicious"), ["failed", "pending", "pending", "pending", "pending"])
  assert.deepEqual(at("prep.cannot_launch"), ["done", "failed", "pending", "pending", "pending"])
  assert.deepEqual(at("prep.build_failed"), ["done", "done", "failed", "pending", "pending"])
  assert.deepEqual(at("prep.trial_failed"), ["done", "done", "done", "failed", "pending"])
  assert.deepEqual(at("prep.agent_lost"), ["done", "done", "done", "failed", "pending"])
  assert.deepEqual(at("prep.output_mismatch"), ["done", "done", "done", "done", "failed"])
  const unknown = watch.stageStrip("failed", failedJob("prep.zz_new"), null)
  assert.equal(unknown.known, false)
  assert.deepEqual(states(unknown), ["pending", "pending", "pending", "pending", "pending"])
  assert.deepEqual(states(watch.stageStrip("review", failedJob("prep.needs_review"), null)), ["review", "done", "done", "done", "done"])
})

test("로그 출처로 지금 단계 짐작: 가장 나중의 build · trial 줄, 없으면 마지막 줄, 줄이 없으면 null", () => {
  assert.equal(watch.lastOriginOf([]), null)
  assert.equal(watch.lastOriginOf([{ origin: "engine" }]), "engine")
  assert.equal(watch.lastOriginOf([{ origin: "build" }, { origin: "engine" }]), "build")
  assert.equal(watch.lastOriginOf([{ origin: "build" }, { origin: "trial" }, { origin: "engine" }]), "trial")
})

// ---- 지켜본 것을 얹기 · 알림 ------------------------------------------------------------

test("지켜본 것 얹기: 도는 동안은 지난 판정을 쓰지 않고, 끝난 뒤에는 읽은 판정을 쓰며, 시작 오류는 잡이 생기면 치운다", async () => {
  const base = await registered("치수 예측 준비 실패")
  assert.notEqual(base.registered.prepare_error, null)
  assert.equal(watch.withLive(base, null), base)
  assert.equal(watch.withLive(base, live(null)), base)
  const running = watch.withLive(base, live(job(), { version: version() }))
  assert.equal(running.registered.prepare_error, null)
  assert.equal(running.readiness, null, "도는 동안 판의 판정은 지난 준비의 것이다")
  assert.deepEqual(running.registered.prepare, { job_id: 22, status: "running" })
  const done = watch.withLive(base, live(job({ status: "succeeded" }), { version: version() }))
  assert.deepEqual(done.readiness, { state: "ready", missing: null, conflicts: null })
})

test("끝난 순간의 알림: 성공 · 실패 · 확인 필요만, 도는 중에는 없다 — 토스트가 아니라 화면 안의 글", () => {
  assert.equal(watch.settleNotice("running"), null)
  assert.equal(watch.settleNotice("waiting"), null)
  assert.equal(watch.settleNotice("succeeded").tone, "ok")
  assert.equal(watch.settleNotice("failed").tone, "err")
  assert.equal(watch.settleNotice("review").tone, "warn")
  const src = readFileSync(join(root, "components/works/register-review/live-result.tsx"), "utf8")
  assert.doesNotMatch(src, /from "sonner"|toast\(/, "알림 종의 토스트와 겹치지 않는다")
  assert.match(src, /role="status"/)
})

// ---- 결과 화면 ------------------------------------------------------------------------

test("기다림 · 진행 중: 상태 글이 갈리고 단계 띠가 서고, 하는 중인 칸 하나만 돈다 · 진행 막대는 없다(12-23 사람: 작업 중인 곳을 그린다)", async () => {
  const base = await registered()
  const queued = resultView(base, live(job({ status: "queued", queue_position: 2 })))
  assert.equal(queued.state, "preparing")
  assert.equal(queued.title, "등록했어요. 준비 순서를 기다리고 있어요")
  assert.equal(queued.queue, "대기 2번째")
  const running = resultView(base, live(job(), { lastOrigin: "trial" }))
  assert.equal(running.title, "등록했어요. 추론 준비를 하고 있어요")
  const out = html(watch.withLive(base, live(job(), { lastOrigin: "trial" })), { live: live(job(), { lastOrigin: "trial" }) })
  assert.match(out, /data-prep-strip/)
  assert.match(out, /data-stage="trial" data-state="current"/)
  assert.match(out, /aria-current="step"/)
  const seen = text(out)
  for (const name of watch.STAGES.map((s) => s.name)) assert.ok(seen.includes(name), name)
  assert.match(seen, /지금 단계는 AI 엔진이 남긴 로그로 짐작한 거예요/)
  assert.doesNotMatch(out, /role="progressbar"|<progress/, "엔진이 진행률을 주지 않아 막대는 없다")
  assert.equal((out.match(/animate-spin/g) ?? []).length, 1, "도는 표시는 하는 중인 칸 하나")
  assert.match(out, /data-state="current"[^>]*>.*?animate-spin/, "도는 표시는 하는 중인 칸에")
})

test("성공이면 읽은 판정으로 추론 가능 · 엇갈림 · 판정 없음을 가르고, 판을 읽기 전에는 읽는 중이다", async () => {
  const base = await registered()
  const done = job({ status: "succeeded" })
  assert.equal(resultView(watch.withLive(base, live(done)), live(done)).title, "등록했어요. 준비 결과를 확인하고 있어요")
  const ready = live(done, { version: version() })
  assert.equal(resultView(watch.withLive(base, ready), ready).state, "ready")
  const noJudge = live(done, { version: version({ readiness: null }) })
  const r = resultView(watch.withLive(base, noJudge), noJudge)
  assert.equal(r.state, "blocked")
  assert.equal(r.title, "등록했어요. 아직 추론할 수 없어요")
  assert.deepEqual(states(r.strip), ["done", "done", "done", "done", "done"])
})

test("확인 필요: 관리자가 정하기 전에는 사람이 확인해야 한다고, 거절했으면 멈춘 곳 안내로, 승인했으면 판정대로", async () => {
  const base = await registered()
  const review = failedJob("prep.needs_review")
  const pending = live(review, { version: version({ prepare: { job_id: 22, status: "failed", error: null }, readiness: null }) })
  const p = resultView(watch.withLive(base, pending), pending)
  assert.equal(p.state, "review")
  assert.equal(p.title, "등록했어요. 사람이 확인해야 해요")
  assert.equal(p.failure, null)
  const rejected = live(review, { version: version({ readiness: null, review: { decision: "rejected", by: 1, at: null, reason: "x" } }) })
  const j = resultView(watch.withLive(base, rejected), rejected)
  assert.equal(j.state, "failed")
  assert.match(j.detail, /관리자가 이 모델 파일을 거절했어요\./)
  assert.match(j.failure.todo, /다른 파일로 바꿔 등록해 주세요/)
  const approved = live(review, { version: version({ review: { decision: "approved", by: 1, at: null, reason: null } }) })
  assert.equal(resultView(watch.withLive(base, approved), approved).state, "ready")
})

test("모자란 것: 엔진이 이름을 준 것은 우리말 이름과 할 일로, 모르는 이름은 화면에 내지 않는다", async () => {
  const base = await registered()
  const view = { ...base, readiness: { state: "blocked", conflicts: null, missing: [{ what: "problem_type", fill: "aas" }, { what: "output_dimensions", fill: "aas" }, { what: "output_result_names", fill: "aas" }, { what: "zz_what", fill: "zz_fill" }] } }
  const r = resultView(view)
  assert.deepEqual(r.missingItems, ["문제 유형 (Problem type) — AAS 를 고쳐 주세요", "출력 이름 (Output) — AAS 를 고쳐 주세요"])
  const seen = text(html(view))
  assert.match(seen, /아직 모자란 것/)
  assert.doesNotMatch(seen, /problem_type|output_dimensions|zz_/)
})

// ---- 실패 안내 --------------------------------------------------------------------------

const LOCATIONS = {
  "prep.model_file_missing": ["모델 파일 (Model)", "검사 (Scan)"],
  "prep.bundle_unreadable": ["모델 파일 (Model)", "검사 (Scan)"],
  "prep.hash_mismatch": ["모델 파일 (Model)", "검사 (Scan)"],
  "prep.scan_malicious": ["모델 파일 (Model)", "검사 (Scan)"],
  "prep.scan_unreadable": ["모델 파일 (Model)", "검사 (Scan)"],
  "prep.cannot_launch": ["실행 코드 (Entry)", "맞대기 (Match)"],
  "prep.build_failed": ["패키지 목록 (requirements)", "이미지 짓기 (Build)"],
  "prep.trial_failed": ["실행 코드 (Entry)", "시험 실행 (Trial)"],
  "prep.opened_files_mismatch": ["실행 코드 (Entry)", "시험 실행 (Trial)"],
  "prep.agent_lost": ["AI 엔진 내부 (Engine)", "시험 실행 (Trial)"],
  "prep.output_mismatch": ["기준 답 (Expected output)", "출력 확인 (Output check)"],
  "prep.reference_missing": ["기준 답 (Expected output)", "출력 확인 (Output check)"],
  "prep.output_unverified": ["기준 입력 (Reference input)", "출력 확인 (Output check)"],
}

test("실패 안내: 코드마다 어느 단계 · 어느 입력이 문제인지 사람 말로 나오고, 코드는 글에 없다", () => {
  for (const [code, [subject, stage]] of Object.entries(LOCATIONS)) {
    const f = failureView(code)
    assert.ok(f.subjects.includes(subject), `${code} 입력 ${f.subjects}`)
    assert.equal(f.stage, stage, code)
    for (const line of [f.problem, f.todo, ...f.subjects]) assert.doesNotMatch(line, /prep\.|[a-z]+_[a-z_]+/, code)
  }
  for (const code of ["prep.job_ended", "prep.env_conflict", "prep.spec_frozen", "prep.spec_in_use", "prep.spec_conflict", "prep.gates_pending", "registration.deploy_engine_unreachable", "registration.deploy_engine_rejected", "prepare.not_started"]) {
    const f = failureView(code)
    assert.deepEqual(f.subjects, ["AI 엔진 내부 (Engine)"], code)
    assert.equal(f.action, null, code)
  }
  const unknown = failureView("prep.zz_new")
  assert.deepEqual(unknown.subjects, [])
  assert.equal(unknown.stage, null)
  assert.equal(unknown.needsDetail, true)
  assert.doesNotMatch(unknown.problem + unknown.todo, /zz_/)
})

test("고치러 갈 칸: 모델 파일 · 실행 코드 · requirements 는 모델 파일 칸, 기준 입력 · 기준 답은 그 칸, 엔진 안쪽은 없다", () => {
  assert.deepEqual(failureView("prep.build_failed").action, { kind: "fix", field: "model.file" })
  assert.deepEqual(failureView("prep.output_mismatch").action, { kind: "fix", field: "model.answer" })
  assert.deepEqual(failureView("prep.output_unverified").action, { kind: "fix", field: "model.input" })
  assert.equal(failureView("prep.job_ended").action, null)
})

test("엔진이 까닭 낱말을 주면 풀어 말하고, 안 주면 「자세한 까닭을 아직 주지 않아요」 라고 한다", () => {
  const without = failureView("prep.cannot_launch")
  assert.equal(without.needsDetail, true)
  assert.deepEqual(without.reasons, [])
  const withReasons = failureView("prep.cannot_launch", { reasons: ["entry_missing", "zz_unknown", "format_not_supported"] })
  assert.equal(withReasons.needsDetail, false)
  assert.deepEqual(withReasons.reasons, ["실행 코드(entry.py)를 찾지 못했어요", "AI 엔진이 아직 실행하지 못하는 모델 파일 형식이에요"])
  assert.equal(failureView("prep.reference_missing").needsDetail, false, "까닭 낱말이 없어도 말할 수 있는 코드는 그렇게 말하지 않는다")
})

test("실패 칸 그림: 어느 단계 · 문제 · 할 일 · 고치러 가기, 같은 결과 안내, 코드는 접힌 자세히 안에만(열기 전에는 글 · 속성 어디에도 없다)", async () => {
  const base = await registered()
  const j = failedJob("prep.build_failed")
  const liveInfo = live(j, { lastOrigin: "build" })
  const view = watch.withLive(base, liveInfo)
  const out = html(view, { live: liveInfo, onFix: () => {} })
  const seen = text(out)
  assert.match(seen, /멈춘 단계 이미지 짓기 \(Build\)/)
  assert.match(seen, /패키지 목록 \(requirements\)/)
  assert.match(seen, /requirements\.txt 를 확인해 고쳐 주세요/)
  assert.ok(seen.includes(SAME_RESULT_LINE))
  assert.ok(seen.includes(NO_DETAIL_LINE))
  assert.match(out, /<button[^>]*>\s*고치러 가기/)
  assert.match(seen, /자세히 \(Details\)/)
  assert.doesNotMatch(out, /prep\.|build_failed|엔진이 준 코드/)
  assert.doesNotMatch(out, /다시 준비 \(Re-prepare\)/)
  // 결과 주소에서는 단추가 아니라 등록 화면으로 가는 링크다(초안은 4단계 안에서만 이어진다).
  assert.match(html(view, { live: liveInfo }), /<a[^>]*href="\/register"[^>]*>\s*고치러 가기/)
  assert.deepEqual(resultView(view, liveInfo).engineDetail, { code: "prep.build_failed", message: "엔진 글" })
})

test("다시 준비: 검사 거절 · 확인 필요만 빼고 실패에 단추가 서고, 일시 원인이 아니면 올린 파일을 그대로 다시 검사한다고 말한다", async () => {
  const base = await registered()
  const lost = live(failedJob("prep.agent_lost"))
  const seen = html(watch.withLive(base, lost), { live: lost, onReprepare: () => {}, reprepare: { busy: false, error: null } })
  assert.match(seen, /<button[^>]*>(?:(?!<\/button>)[^])*다시 준비 \(Re-prepare\)/)
  assert.doesNotMatch(text(seen), new RegExp(SAME_RESULT_LINE.slice(0, 12)))
  assert.match(html(watch.withLive(base, lost), { live: lost, onReprepare: () => {}, reprepare: { busy: true, error: null } }), /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>)[^])*다시 시작하고 있어요/)
  assert.match(text(html(watch.withLive(base, lost), { live: lost, onReprepare: () => {}, reprepare: { busy: false, error: "다시 준비를 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요." } })), /다시 준비를 시작하지 못했어요/)
  for (const code of ["prep.trial_failed", "prep.build_failed", "prep.cannot_launch", "prep.output_mismatch", "prep.job_ended"]) {
    const l = live(failedJob(code))
    const out = html(watch.withLive(base, l), { live: l, onReprepare: () => {} })
    assert.match(out, /다시 준비 \(Re-prepare\)/, code)
    assert.doesNotMatch(text(out), /같은 파일로는 같은 결과가 나와요/, code)
    if (code !== "prep.job_ended") assert.match(text(out), /올린 파일을 그대로 다시 검사해요/, code)
  }
  for (const code of ["prep.scan_malicious", "prep.scan_unreadable", "prep.needs_review", "prepare.not_started", "registration.deploy_engine_unreachable"]) {
    const l = live(failedJob(code))
    const out = html(watch.withLive(base, l), { live: l, onReprepare: () => {} })
    assert.doesNotMatch(out, /다시 준비 \(Re-prepare\)/, code)
  }
  assert.match(text(html(watch.withLive(base, live(failedJob("prep.trial_failed"))), { live: live(failedJob("prep.trial_failed")) })), /같은 파일로는 같은 결과가 나와요 — 고쳐서 다시 등록해 주세요\./)
})

test("일시 원인 판정: 실행기를 잃음은 코드만으로, 작업 폴더 실패 · 시작 시간 초과는 엔진이 까닭 낱말을 줄 때만 — 모델 상세의 단추 규칙은 그대로", async () => {
  assert.equal(isTransientPrepFailure("prep.agent_lost"), true)
  assert.equal(isTransientPrepFailure("prep.build_failed"), false)
  assert.equal(isTransientPrepFailure("prep.build_failed", { reason: "workspace_failed" }), true)
  assert.equal(isTransientPrepFailure("prep.trial_failed", { reasons: ["start_timeout"] }), true)
  assert.equal(isTransientPrepFailure("prep.trial_failed", { reason: "workspace_failed" }), true)
  assert.equal(isTransientPrepFailure("prep.output_mismatch", { reason: "start_timeout" }), false)
  assert.equal(isTransientPrepFailure("prep.scan_malicious", { reasons: ["start_timeout"] }), false)
  assert.equal(isTransientPrepFailure(null), false)
  assert.deepEqual(detailWords({ reasons: ["a", 3, ""], reason: "b", cause: "c" }), ["a", "b", "c"])
  assert.deepEqual(detailWords("x"), [])
  const { canReprepare } = await load("lib/register/reprepare.ts")
  assert.equal(canReprepare({ prepare: { status: "failed", error: { code: "prep.zz_unknown" } } }), true, "모델 상세 단추는 모르는 실패도 눌러 볼 수 있다")
  assert.equal(failureView("prep.build_failed", { reason: "workspace_failed" }).transient, true)
})

test("준비를 시작하지 못한 등록: 이름이 엔진 응답의 코드와 맞아 까닭을 말하고(옛 이름도 받는다), 없는 잡이면 시작 기록이 없다고 한다", async () => {
  const base = await registered()
  for (const code of ["registration.deploy_engine_unreachable", "registration.deploy_engine_rejected", "prepare.not_started"]) {
    const view = { ...base, registered: { ...base.registered, prepare: null, prepare_error: { code, status: 503 } } }
    const r = resultView(view)
    assert.equal(r.state, "failed", code)
    assert.doesNotMatch(r.detail, /까닭을 아직 알 수 없어요/, code)
    assert.ok(r.failure.problem.length > 0)
  }
})

// ---- 지켜보는 부품 · 중계 · 로그 ------------------------------------------------------------

test("견본 출처에서는 엔진을 지켜보지 않고 순수 부품 그대로, real 이면 지켜보는 부품이 서고 로그 칸이 있다", async () => {
  const view = await registered()
  const plain = renderToStaticMarkup(React.createElement(LiveResult, { view, mode: "sample" }))
  assert.equal(plain, html(view))
  const watching = renderToStaticMarkup(React.createElement(LiveResult, { view, mode: "real" }))
  assert.match(text(watching), /준비 로그 \(Logs\)/)
  assert.match(text(watching), /로그를 읽고 있어요/)
  // 12-23 사람: 다섯 단계는 처음부터 그대로 있다 — 잡을 읽기 전에는 모두 「기다림」.
  assert.match(watching, /data-prep-strip/, "엔진에 맡긴 판이면 잡을 읽기 전에도 띠가 선다")
  assert.deepEqual([...watching.matchAll(/data-stage="\w+" data-state="(\w+)"/g)].map((m) => m[1]), ["pending", "pending", "pending", "pending", "pending"], "읽기 전에는 다섯 칸 모두 기다림")
})

test("중계 허용 목록에 준비 잡 로그가 있고, 쓰기 길은 늘지 않는다", () => {
  const src = readFileSync(join(root, "app/api/deploy-engine/[...path]/route.ts"), "utf8")
  assert.match(src, /method: "GET", pattern: \/\^prep-jobs\\\/\\d\+\\\/logs\$\//)
  assert.doesNotMatch(src, /method: "POST", pattern: \/\^prep-jobs/)
})

test("준비 로그 읽기: 중계 길로 마지막 순번 뒤부터, 줄 꼴은 학습 · 추론과 같다", async () => {
  const { getPrepJobLogs } = await load("lib/deploy-engine/client.ts")
  const f = fakeFetch({
    "/api/deploy-engine/prep-jobs/22/logs?after=0&limit=2000": { job_id: 22, kind: "prep", scope: "all", lines: [{ seq: 1, at: "2026-12-18T05:35:05.969682Z", attempt: 1, origin: "trial", text: "x" }], next_after: 1, more: false, finished: true, truncated: false, dropped_lines: 0, expired: false },
  })
  try {
    const r = await getPrepJobLogs(22, 0)
    assert.equal(r.kind, "ok")
    assert.equal(r.data.lines[0].origin, "trial")
    assert.equal(f.calls.length, 1)
  } finally {
    f.restore()
  }
})

test("준비 로그 줄: 출처 이름표가 이미지 짓기 · 시험 실행 · 엔진이고, 접힌 이름은 「준비 로그」", async () => {
  const log = await load("lib/training/engine-log.ts")
  const { appendOutput, EMPTY_OUTPUT } = await load("lib/training/output-lines.ts")
  assert.equal(log.originBadge("build", "prep"), "이미지 짓기")
  assert.equal(log.originBadge("trial", "prep"), "시험 실행")
  assert.equal(log.originBadge("engine", "prep"), "엔진")
  assert.equal(log.originBadge("build", "train"), "기타", "다른 종류의 이름표는 그대로다")
  const out = appendOutput(EMPTY_OUTPUT, { lines: [{ seq: 1, at: "2026-12-18T05:35:05Z", attempt: 1, origin: "build", text: "pip install" }, { seq: 2, at: "2026-12-18T05:35:06Z", attempt: 1, origin: "trial", text: "started" }], truncated: false, dropped_lines: 0 })
  assert.deepEqual(log.rowsOf(out, "prep").map((r) => r.badge), ["이미지 짓기", "시험 실행"])
  assert.equal(log.foldOf(out, "prep").summary, "준비 로그 (2줄)")
  assert.equal(log.emptyText("prep", "empty"), "엔진이 남긴 준비 로그가 없어요")
  const { EngineLogFold } = await load("components/works/engine-log.tsx")
  const open = renderToStaticMarkup(React.createElement(EngineLogFold, { logs: out, kind: "prep", live: true, defaultOpen: true }))
  assert.match(open, /<details[^>]*open=""/)
  assert.match(text(open), /pip install/)
  const closed = renderToStaticMarkup(React.createElement(EngineLogFold, { logs: out, kind: "prep" }))
  assert.doesNotMatch(closed, /pip install/)
})

// ---- 등록 단계 오류 낱말 -----------------------------------------------------------------------

test("등록 오류 낱말: 서비스가 실제로 내는 이름(deploy_engine_*)과 옛 이름이 같은 말이고, 빠졌던 셋은 고칠 칸으로 안내한다", async () => {
  const { errorView, ERROR_WORDS, UNKNOWN_ERROR } = await load("lib/register/error-words.ts")
  assert.deepEqual(errorView({ code: "registration.deploy_engine_unreachable" }), errorView({ code: "registration.de_unreachable" }))
  assert.deepEqual(errorView({ code: "registration.deploy_engine_rejected" }), errorView({ code: "registration.de_rejected" }))
  assert.notDeepEqual(errorView({ code: "registration.deploy_engine_unreachable" }), UNKNOWN_ERROR)
  assert.notDeepEqual(errorView({ code: "registration.deploy_engine_rejected" }), UNKNOWN_ERROR)
  assert.deepEqual(errorView({ code: "registration.bundle_build_failed" }).action, { kind: "fix", field: "model.file" })
  assert.deepEqual(errorView({ code: "registration.no_dataset" }).action, { kind: "fix", field: "dataset.file" })
  assert.deepEqual(errorView({ code: "registration.reserved_key" }).action, { kind: "pick" })
  for (const code of ["registration.bundle_build_failed", "registration.reserved_key", "registration.no_dataset"]) assert.notDeepEqual(errorView({ code }), UNKNOWN_ERROR, code)
  for (const [code, view] of Object.entries(ERROR_WORDS)) assert.doesNotMatch(view.text, /[a-z]+[._][a-z_]+|\(|\)/, code)
})

test("서비스 등록 오류 코드는 모두 우리말 낱말이 있거나 일부러 일반 문장이다 — 새 코드가 생기면 이 시험이 알린다", async () => {
  const { ERROR_WORDS } = await load("lib/register/error-words.ts")
  const src = readFileSync(join(root, "..", "services/registry-engine/app/register.py"), "utf8") + readFileSync(join(root, "..", "services/registry-engine/app/main.py"), "utf8")
  const used = new Set([...src.matchAll(/"(registration\.[a-z_]+)"/g)].map((m) => m[1]))
  // 등록 화면(3단계)이 만나지 않는 코드: 지우기 · 학습 결과 등록 · 복원 · 읽기 전용 길
  assert.ok(used.has("registration.reserved_key") && used.size > 15, `읽은 코드 ${used.size}개`)
  const elsewhere = /delete_|train_|restore_|not_found$|no_annotation_file|undecided_dataset_missing|\.not_wired$|\.bad_actor$/
  const missing = [...used].filter((c) => !Object.hasOwn(ERROR_WORDS, c) && !elsewhere.test(c))
  assert.deepEqual(missing, [])
})

test("띠 따라 그리기(12-23 사람): 엔진이 빨리 끝나도 1 → 2 → 3 차례로 끝남, 멈춘 칸은 그다음에 빨강", async () => {
  const W = await load("lib/register/prep-watch.ts")
  const failedAtBuild = W.stageStrip("failed", { error: { code: "prep.build_failed", message: "" } }, null).stages
  assert.equal(W.paceGoal(failedAtBuild), 2, "끝남이 이어진 칸 둘까지 따라간다")
  const frames = [0, 1, 2].map((n) => W.pacedStages(failedAtBuild, n).map((s) => s.state))
  assert.deepEqual(frames[0], ["current", "pending", "pending", "pending", "pending"])
  assert.deepEqual(frames[1], ["done", "current", "pending", "pending", "pending"])
  assert.deepEqual(frames[2], ["done", "done", "failed", "pending", "pending"], "따라잡으면 멈춘 칸이 빨강")
  const ok = W.stageStrip("succeeded", null, null).stages
  assert.equal(W.paceGoal(ok), 5)
  assert.equal(W.paceGoal(W.stageStrip("review", null, null).stages), 0, "확인 필요는 기다리지 않는다")
  assert.deepEqual(W.pacedStages(ok, 3).map((s) => s.state), ["done", "done", "done", "current", "pending"])
  assert.deepEqual(W.pacedStages(ok, 5).map((s) => s.state), ["done", "done", "done", "done", "done"])
  const review = W.stageStrip("review", null, null).stages
  assert.deepEqual(W.pacedStages(review, 0).map((s) => s.state), review.map((s) => s.state), "확인 필요 띠는 따라 그리지 않고 그대로")
})

// ---- 이미지 짓기 실패의 까닭(0343): 엔진 낱말 꼴 · 준비 로그 ------------------------------------------------

test("까닭 낱말: 엔진이 실제로 싣는 꼴(notices 의 build_reason: · trial_reason: · gate_issues build.reason)을 앞말 떼고 읽는다", () => {
  assert.deepEqual(detailWords({ notices: ["file_extension_mismatch", "build_reason:base_missing"] }), ["base_missing"], "알림 낱말은 까닭이 아니다")
  assert.deepEqual(detailWords({ notices: ["trial_reason:start_timeout", "build_reason:"] }), ["start_timeout"])
  assert.deepEqual(detailWords({ build: { state: "failed", reason: "install_failed" } }), ["install_failed"])
  assert.equal(isTransientPrepFailure("prep.build_failed", { notices: ["build_reason:workspace_failed"] }), true)
  assert.equal(isTransientPrepFailure("prep.trial_failed", { notices: ["trial_reason:start_timeout"] }), true)
  assert.equal(isTransientPrepFailure("prep.build_failed", { notices: ["build_reason:base_missing"] }), false)
})

test("이미지 짓기 실패: 실행 환경 없음(base_missing)은 requirements 탓이 아니라고, 설치 실패는 로그 끝 줄을 보라고 말한다", () => {
  const base = failureView("prep.build_failed", { notices: ["build_reason:base_missing"] })
  assert.equal(base.stage, "이미지 짓기 (Build)")
  assert.deepEqual(base.subjects, ["AI 엔진 내부 (Engine)"])
  assert.match(base.problem, /프레임워크를 돌릴 실행 환경\(기준 이미지\)이 AI 엔진에 없어요 — requirements 문제가 아니에요/)
  assert.doesNotMatch(base.todo, /requirements\.txt 를 확인해 고쳐/)
  assert.equal(base.needsDetail, false)
  const install = failureView("prep.build_failed", { build: { reason: "install_failed" } }, { tail: "ERROR: pkg-zz==9 not found", empty: false })
  assert.deepEqual(install.subjects, ["패키지 목록 (requirements)"])
  assert.match(install.todo, /준비 로그의 끝 줄/)
  assert.equal(install.logTail, "ERROR: pkg-zz==9 not found")
  for (const line of [base.problem, base.todo, install.problem, install.todo]) assert.doesNotMatch(line, /prep\.|base_missing|install_failed/)
})

test("requirements_needed(기준 이미지 없는 프레임워크 · requirements 없음): 이미지 짓기 단계에서 묶음 탓으로, 실행 코드와 requirements 를 zip 으로 다시 올리라고 말한다", () => {
  const want = {
    problem: "이 모델의 프레임워크는 AI 엔진에 따로 실행 환경이 없어, 묶음의 requirements.txt 로 설치해야 해요 — requirements 가 없거나 비어 있어요.",
    todo: "실행 코드(entry.py)와 requirements.txt(필요한 패키지와 판, 예: torch==2.x)를 모델 파일과 함께 zip 으로 다시 올려 주세요.",
  }
  // 엔진이 실제로 싣는 꼴 셋: 알림 낱말 · gate_issues 의 build.reason · reasons
  for (const detail of [{ notices: ["file_extension_mismatch", "build_reason:requirements_needed"] }, { build: { state: "failed", reason: "requirements_needed" } }, { reasons: ["requirements_needed"] }]) {
    const f = failureView("prep.build_failed", detail)
    assert.equal(f.stage, "이미지 짓기 (Build)")
    assert.deepEqual(f.subjects, ["모델 파일 (Model)"], "묶음(사용자가 올린 것)이 대상이고 엔진이 아니다")
    assert.equal(f.problem, want.problem)
    assert.equal(f.todo, want.todo)
    assert.deepEqual(f.action, { kind: "fix", field: "model.file" }, "다른 모델 파일 문제와 같은 고치러 가기")
    assert.equal(f.transient, false, "같은 파일은 같은 결과 — 다시 준비로 풀리지 않는다")
    assert.equal(f.needsDetail, false)
    for (const line of [f.problem, f.todo]) assert.doesNotMatch(line, /prep\.|requirements_needed|build_reason/)
  }
  assert.equal(isTransientPrepFailure("prep.build_failed", { notices: ["build_reason:requirements_needed"] }), false)
  assert.deepEqual(detailWords({ notices: ["build_reason:requirements_needed", "trial_reason:requirements_needed"] }), ["requirements_needed"])
  // 드물게 시험 관문의 까닭으로 오면 단계는 시험 실행
  const trial = failureView("prep.trial_failed", { notices: ["trial_reason:requirements_needed"] })
  assert.equal(trial.stage, "시험 실행 (Trial)")
  assert.equal(trial.problem, want.problem)
  assert.equal(trial.todo, want.todo)
  assert.deepEqual(trial.action, { kind: "fix", field: "model.file" })
  assert.equal(trial.transient, false)
  assert.equal(trial.needsDetail, false)
  // 모르는 시험 까닭은 기본 글 그대로
  assert.match(failureView("prep.trial_failed", { notices: ["trial_reason:zz_new"] }).problem, /모델을 시험으로 띄우지 못했어요/)
  // 준비 로그가 있어도 낱말이 먼저
  assert.equal(failureView("prep.build_failed", { notices: ["build_reason:requirements_needed"] }, { tail: "some tail", empty: false }).problem, want.problem)
})

test("시험 띄우기 포트가 거듭 겹침(port_exhausted): 까닭을 그대로 말하고 「다시 준비」 를 권한다. 멈춘 단계는 시험 실행", () => {
  const f = failureView("prep.trial_failed", { notices: ["trial_reason:port_exhausted"] })
  assert.equal(f.stage, "시험 실행 (Trial)")
  assert.match(f.problem, /시험할 포트를 네 번 골랐지만 모두 다른 프로그램이 쓰고 있었습니다/)
  assert.match(f.todo, /잠시 뒤 「다시 준비」 를 누르거나 다시 올려/)
  assert.equal(f.action, null)
  assert.equal(f.transient, true)
  assert.equal(f.needsDetail, false)
})

test("모델을 읽다가 난 오류(load_failed): 그렇다고 말하고, 까닭을 안 줬다는 말은 하지 않는다. 다시 준비로는 풀리지 않는다", () => {
  const f = failureView("prep.trial_failed", { notices: ["trial_reason:load_failed"] })
  assert.equal(f.stage, "시험 실행 (Trial)")
  assert.equal(f.problem, "모델을 읽는 중 오류가 났어요.")
  assert.match(f.todo, /실행 코드와 모델 파일을 확인/)
  assert.deepEqual(f.action, { kind: "fix", field: "model.file" })
  assert.equal(f.transient, false)
  assert.equal(f.needsDetail, false)
  assert.equal(failureView("prep.trial_failed").needsDetail, true, "까닭이 안 온 시험 실패는 그대로")
})

test("framework_unknown(엔진은 이제 내지 않지만 옛 잡이 가질 수 있다)은 그대로 말한다", () => {
  const f = failureView("prep.build_failed", { notices: ["build_reason:framework_unknown"] })
  assert.equal(f.stage, "이미지 짓기 (Build)")
  assert.match(f.problem, /프레임워크를 알 수 없어 실행 환경을 고르지 못했어요/)
  assert.match(f.todo, /AAS 의 프레임워크 칸과 모델 파일 꼴/)
  assert.equal(f.transient, false)
})

test("이미지 짓기 실패 — 엔진이 까닭을 안 줄 때(지금): 로그 끝 줄이 디스크 부족이면 엔진 쪽, 다른 끝 줄이면 설치 실패, 줄이 없으면 설치 전 멈춤", () => {
  const full = "docker run 실패(끝 코드 1): ERROR: Could not install packages due to an OSError: [Errno 28] No space left on device"
  const disk = failureView("prep.build_failed", null, { tail: full, empty: false })
  assert.deepEqual(disk.subjects, ["AI 엔진 내부 (Engine)"])
  assert.match(disk.problem, /설치 공간이 모자라 .* requirements 문제가 아니에요/)
  assert.equal(disk.action, null)
  assert.equal(disk.logTail, full)
  assert.equal(disk.needsDetail, false)
  // 낱말이 install_failed 여도 끝 줄이 디스크 부족이면 그쪽이 더 정확하다
  assert.equal(failureView("prep.build_failed", { notices: ["build_reason:install_failed"] }, { tail: full, empty: false }).problem, disk.problem)
  const other = failureView("prep.build_failed", null, { tail: "ERROR: No matching distribution for pkg-zz", empty: false })
  assert.match(other.problem, /패키지 설치 단계에서 멈췄어요/)
  assert.equal(other.logTail, "ERROR: No matching distribution for pkg-zz")
  const none = failureView("prep.build_failed", null, { tail: null, empty: true })
  assert.match(none.problem, /설치를 시작하기 전에 멈췄어요/)
  assert.match(none.problem, /실행 환경이 AI 엔진에 없거나/)
  assert.equal(none.needsDetail, true, "줄이 없으면 엔진이 까닭을 주지 않았다는 말도 남긴다")
  // 로그를 아직 모르면 기본 글: requirements 하나로 단정하지 않는다
  const unknown = failureView("prep.build_failed")
  assert.match(unknown.problem, /패키지 설치가 실패했거나, 이 모델의 프레임워크를 돌릴 실행 환경이 AI 엔진에 없을 수 있어요/)
  assert.ok(unknown.subjects.includes("AI 엔진 내부 (Engine)"))
})

test("준비 로그 요약: 읽기 전 null · 끝 줄은 마지막 빈 줄 아닌 줄 · 줄 없음은 잡이 끝난 뒤에만", () => {
  assert.equal(watch.logSummaryOf([], false, true), null)
  assert.deepEqual(watch.logSummaryOf([], true, false), { tail: null, empty: false })
  assert.deepEqual(watch.logSummaryOf([], true, true), { tail: null, empty: true })
  assert.deepEqual(watch.logSummaryOf([{ text: "a" }, { text: " b " }, { text: "  " }], true, true), { tail: "b", empty: false })
  assert.deepEqual(watch.logSummaryOf([], true, true, true), { tail: null, empty: false }, "보존 기간이 지나 지운 로그는 빈 것이 아니다")
})

test("실패 칸 그림: 로그 끝 줄을 보이고, 디스크 부족이면 requirements 를 고치라고 하지 않는다", async () => {
  const base = await registered()
  const liveInfo = live(failedJob("prep.build_failed"), { lastOrigin: "build", log: { tail: "OSError: [Errno 28] No space left on device", empty: false } })
  const seen = text(html(watch.withLive(base, liveInfo), { live: liveInfo }))
  assert.match(seen, /로그 끝 줄 \(Last log line\) OSError: \[Errno 28\] No space left on device/)
  assert.match(seen, /설치 공간이 모자라/)
  assert.doesNotMatch(seen, /requirements\.txt 를 확인해 고쳐/)
  assert.ok(!seen.includes(NO_DETAIL_LINE))
})

// ---- 출력 확인이 판정을 따른다(0343 판 24: 시험 · 답 맞대기 통과, 판정 risk — 출력 이름 엇갈림) ----------------------

const outputConflict = { output_names: { declared: ["yy"], answer_keys: ["yy", "k2", "k3"], absent: [], undescribed: ["k2", "k3"] } }

test("단계 띠: 판정에 출력 쪽 엇갈림이 있으면 출력 확인 칸은 끝남이 아니라 확인 필요, 다른 엇갈림은 그대로 끝남", () => {
  assert.deepEqual(states(watch.stageStrip("succeeded", job({ status: "succeeded" }), "trial", outputConflict)), ["done", "done", "done", "done", "review"])
  assert.deepEqual(states(watch.stageStrip("succeeded", job({ status: "succeeded" }), "trial", { python_version: { aas: "3.10", actual: "3.12" } })), ["done", "done", "done", "done", "done"])
  assert.deepEqual(states(watch.stageStrip("review", failedJob("prep.needs_review"), null, outputConflict)), ["review", "done", "done", "done", "review"])
  // 출력 확인만 확인 필요인 띠는 차례로 따라 그린 뒤 그 칸에서 멈춘다
  const strip = watch.stageStrip("succeeded", null, null, outputConflict).stages
  assert.equal(watch.paceGoal(strip), 4)
  assert.deepEqual(watch.pacedStages(strip, 2).map((s) => s.state), ["done", "done", "current", "pending", "pending"])
  assert.deepEqual(watch.pacedStages(strip, 4).map((s) => s.state), ["done", "done", "done", "done", "review"])
})

test("결과 화면: 성공했지만 판정이 risk(출력 이름 엇갈림)면 출력 확인 칸이 확인 필요이고 무엇이 엇갈렸는지 한 줄", async () => {
  const base = await registered()
  const liveInfo = live(job({ status: "succeeded" }), { lastOrigin: "trial", version: version({ readiness: { state: "risk", missing: null, conflicts: outputConflict } }) })
  const view = watch.withLive(base, liveInfo)
  const r = resultView(view, liveInfo)
  assert.equal(r.strip.stages.at(-1).state, "review")
  assert.equal(r.outputCheck, "출력 이름이 AAS 와 달라요 — AAS 출력 1개(yy), 모델 답의 열쇠 3개(yy · k2 · k3), AAS 에 없는 답 2개(k2 · k3). 이대로는 추론할 수 없어요 — AAS 출력 정의를 모델 답에 맞춰 주세요.")
  const seen = text(html(view, { live: liveInfo }))
  assert.match(seen, /출력 확인 \(Output check\) 확인 필요 — 출력 이름이 AAS 와 달라요/)
  // 엇갈림이 없으면 줄도 없다
  const okLive = live(job({ status: "succeeded" }), { version: version() })
  assert.equal(resultView(watch.withLive(base, okLive), okLive).outputCheck, null)
})
