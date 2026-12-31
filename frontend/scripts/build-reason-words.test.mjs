// 이미지 짓기 실패 까닭 셋의 안내 글(0365). 의존 없음:  node --test scripts/build-reason-words.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { BUILD_REASON_TEXTS, PORT_EXHAUSTED, TRANSIENT_BUILD_REASONS } from "../lib/deploy-engine/build-reason-words.ts"

test("없는 패키지: 이름 · 버전을 고쳐 다시 올리라고 하고, 모델 파일 칸으로 보낸다", () => {
  const t = BUILD_REASON_TEXTS.package_not_found
  assert.match(t.problem, /찾을 수 없어요/)
  assert.match(t.todo, /requirements\.txt 를 고친 뒤/)
  assert.deepEqual(t.action, { kind: "fix", field: "model.file" })
})

test("맞는 wheel 없음: 다른 버전이나 다른 패키지로 바꾸라고 한다", () => {
  const t = BUILD_REASON_TEXTS.no_wheel
  assert.match(t.problem, /wheel/)
  assert.match(t.todo, /다른 버전이나 다른 패키지/)
  assert.deepEqual(t.action, { kind: "fix", field: "model.file" })
})

test("색인에 못 닿음: 파일 탓으로 돌리지 않고 「다시 준비」 를 권한다. 짓기 까닭의 일시 원인은 이것 하나고, 시험 까닭 port_exhausted 가 더 있다", () => {
  const t = BUILD_REASON_TEXTS.index_unreachable
  assert.match(t.problem, /requirements 문제가 아니에요/)
  assert.match(t.todo, /다시 준비/)
  assert.equal(t.action, null)
  assert.deepEqual(TRANSIENT_BUILD_REASONS, ["index_unreachable", "port_exhausted"])
})

test("세 까닭의 글이 서로 다르고 엔진 낱말을 화면 글에 내지 않는다", () => {
  const all = Object.values(BUILD_REASON_TEXTS)
  assert.equal(new Set(all.map((t) => t.problem)).size, 3)
  for (const t of all) assert.doesNotMatch(t.problem + t.todo, /package_not_found|no_wheel|index_unreachable/)
})

test("포트 겹침은 이미지 짓기 까닭 표에 섞이지 않고, 엔진 낱말을 화면 글에 내지 않는다", () => {
  assert.equal("port_exhausted" in BUILD_REASON_TEXTS, false)
  assert.doesNotMatch(PORT_EXHAUSTED.problem + PORT_EXHAUSTED.todo, /port_exhausted/)
})
