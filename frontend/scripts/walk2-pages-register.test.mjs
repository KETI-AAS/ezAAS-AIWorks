// 등록 화면 · 준비 결과(검수 회차 2 의 26 · 47 · 48번). 값은 모두 지어낸 것.
import assert from "node:assert/strict"
import { test } from "node:test"

import { mount } from "./hook-runner.mjs"
import { h, html, load, textOf } from "./screen-support.mjs"

const { reuseNotice } = await load("lib/register/dataset-reuse.ts")
const { contractNoticeWord } = await load("lib/register/code-words.ts")
const { EngineLogFold } = await load("components/works/engine-log.tsx")
const { appendOutput, EMPTY_OUTPUT } = await load("lib/training/output-lines.ts")
const { failureView } = await load("lib/register/prep-failure.ts")
const { PrepFailureCard } = await load("components/works/register-review/prep-failure-card.tsx")
const { usePrepExtras } = await load("components/registry-engine/register/prep-extras.tsx")

test("26번: 같은 파일이라도 AAS 의 데이터셋 정보가 다르면 새 판이 된다고 적는다(서비스의 재사용 조건 그대로)", () => {
  const text = reuseNotice({ name: "지어낸 데이터", versionCount: 2 })
  assert.match(text, /판 2개\. 파일과 AAS 의 데이터셋 정보가 모두 같으면 기존 판을 그대로 쓰고, 하나라도 다르면 새 판으로 들어가요\./)
  assert.doesNotMatch(text, /같은 파일이면 기존/)
})

test("47번: 실제로 확인하지 못해 적지 않았다는 말은 무엇을 확인하지 못했는지 말한다", () => {
  assert.equal(contractNoticeWord("train_contract.not_real"), "AI 엔진이 이 모델을 실제로 돌려 확인하지 못해 적지 않았습니다")
})

test("47번: 준비 로그의 JSON 영어 줄은 「자세히」 안에 접고, 다른 줄과 학습 로그는 그대로다", () => {
  const line = (seq, text) => ({ seq, at: "2026-01-05T09:00:00Z", attempt: 1, origin: "container", text })
  const logs = appendOutput(EMPTY_OUTPUT, { lines: [line(1, '{"event":"made_up_event"}'), line(2, "{지어낸 말 — JSON 아님"), line(3, "모델을 읽었어요")], truncated: false, dropped_lines: 0, expired: false })
  const prep = html(h(EngineLogFold, { logs, kind: "prep", defaultOpen: true }))
  assert.equal(prep.match(/<summary[^>]*>자세히<\/summary>/g)?.length, 1)
  assert.match(prep, /<summary[^>]*>자세히<\/summary><span[^>]*>\{&quot;event&quot;:&quot;made_up_event&quot;\}<\/span><\/details>/)
  assert.doesNotMatch(html(h(EngineLogFold, { logs, kind: "train", defaultOpen: true })), /자세히/)
})

test("48번: 다시 준비한 뒤에도 같은 까닭이면, 검사가 끝난 때가 새로 돈 것을 알려 준다", () => {
  const failure = failureView("prep.cannot_launch")
  const at = "2026-01-05T09:08:07Z"
  const shown = new Date(at).toLocaleString("ko-KR", { hour12: false })
  assert.match(textOf(h(PrepFailureCard, { failure, engineDetail: null, finishedAt: at })), new RegExp(`이 검사가 끝난 때 ${shown}`))
  assert.doesNotMatch(textOf(h(PrepFailureCard, { failure, engineDetail: null, finishedAt: null })), /검사가 끝난 때/)

  const job = { job_id: 5, status: "failed", error: { code: "prep.cannot_launch", message: "" }, finished_at: at }
  let card
  const Screen = () => {
    card = usePrepExtras({ result: { ai_model_id: 9, ai_model_version_id: 9, aas_composition_id: 1, aas_instance_id: 0, prepare: { job_id: 5, status: "queued" }, prepare_error: null, skipped: [], dataset: { ai_dataset_id: 1, aid_version_id: 1, name: "d", version: "1", reused: false, notes: [] } }, modelTitle: "m", jobId: 5, job, version: null, finished: true, onReprepare() {}, reprepare: { busy: false, error: null } }).job
    return null
  }
  globalThis.fetch = async () => new Response("{}", { status: 404 })
  const view = mount(Screen)
  const found = [card.props.children].flat().find((el) => el?.type === PrepFailureCard)
  view.unmount()
  assert.equal(found.props.finishedAt, at)
})
