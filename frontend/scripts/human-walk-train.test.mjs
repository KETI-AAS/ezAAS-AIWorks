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
