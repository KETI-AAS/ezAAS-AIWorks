// 내부 말 대신 사용자가 읽을 글(카드 0371 · 검수 회차 2 의 45 · 47번).  node --test scripts/walk2-words.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { load } from "./screen-support.mjs"

const { inferenceReason } = await load("lib/inference/readiness-reason.ts")
const { prepJobView } = await load("lib/register/prep-job-view.ts")
const { readinessView } = await load("lib/register/readiness-view.ts")

test("45번: 추론할 수 없는 까닭에 내부 말을 쓰지 않고, 까닭이 없으면 줄표만 남기지 않는다", () => {
  const entry = { state: "no_contract", missing: 0, source: "engine" }
  assert.equal(inferenceReason({ ...entry, detail: "모델 올리기에 실패했어요." }), "지금은 추론할 수 없습니다 — 모델 올리기에 실패했어요.")
  assert.equal(inferenceReason(entry), "지금은 추론할 수 없습니다")
})

test("47번: 준비 실패 글 앞에 오류 코드를 붙이지 않는다. 글이 없을 때만 코드를 보인다", () => {
  const failed = (error) => prepJobView({ status: "failed", error }).detail
  assert.equal(failed({ code: "prep.cannot_launch", message: "이 묶음은 띄울 수 없다" }), "이 묶음은 띄울 수 없다")
  assert.equal(failed({ code: "prep.cannot_launch", message: "" }), "prep.cannot_launch")
})

test("47번: 판정이 없을 때 같은 말을 되풀이하지 않는다", () => {
  assert.equal(readinessView(null).stateLabel, "아직 판정 전")
})

test("3번 안내 글: 5분을 넘겨 끊기면 작업이 계속될 수 있다고 알리고, 못 닿은 것과 가른다", async () => {
  process.env.DATASET_ENGINE_URL = "http://dataset.test"
  const { POST } = await load("app/api/dataset-engine/[...path]/route.ts")
  const { DatasetEngineError } = await load("lib/api/dataset-engine.ts")
  const path = ["mapping", "builds", "bld_a", "generate"]
  const shown = async (cause) => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed", { cause })
    }
    const res = await POST(new Request(`http://screen.test/api/dataset-engine/${path.join("/")}`, { method: "POST", body: "{}" }), { params: Promise.resolve({ path }) })
    return new DatasetEngineError(res.status, await res.json()).message
  }
  const cut = await shown({ code: "UND_ERR_HEADERS_TIMEOUT" })
  assert.match(cut, /^5분 넘게 답이 없어 .*계속되고 있을 수 있어요/)
  assert.doesNotMatch(cut, /다시 해 주세요/)
  assert.match(await shown({ code: "ECONNREFUSED" }), /연결하지 못했어요/)
})
