// 마이페이지(검수 회차 2 의 7번).
import assert from "node:assert/strict"
import { mock, test } from "node:test"

import { mount } from "./hook-runner.mjs"
import { load } from "./screen-support.mjs"

const { MyTrainingHistory, HISTORY_REFRESH_MS } = await load("components/my/my-training-history.tsx")
const { MyTrainingList } = await load("components/my/my-training-list.tsx")

const row = (jobId, status) => ({ jobId, status, statusLabel: status === "running" ? "실행 중" : "완료", createdAt: null, finishedAt: null, baseName: "시험", datasetName: "시험", produced: null })
const tick = () => new Promise((ok) => setImmediate(ok))
const drain = async () => {
  for (let i = 0; i < 20; i++) await tick()
}

test("7번: 진행 중인 줄이 있을 때만 조용히 다시 읽고, 더 받은 줄을 남기며, 끝나면 멈춘다", async () => {
  mock.timers.enable({ apis: ["setInterval"] })
  globalThis.document = { visibilityState: "visible" }
  // 진행 중인 줄(1)은 둘째 쪽에 있다.
  const calls = []
  let done = false
  let broken = false
  globalThis.fetch = async (url) => {
    calls.push(String(url))
    if (broken) throw new Error("끊김")
    return String(url).includes("before=")
      ? Response.json({ items: [row(1, done ? "completed" : "running")], next_before: null })
      : Response.json({ items: [row(3, "completed"), row(2, "completed")], next_before: "c2" })
  }
  const view = mount(MyTrainingHistory)
  const list = () => view.find(MyTrainingList).props
  const step = async () => {
    mock.timers.tick(HISTORY_REFRESH_MS)
    await drain()
    await view.settle()
  }
  await view.until(() => list().rows, "첫 쪽")
  await step()
  assert.equal(calls.length, 1, "진행 중인 줄이 없으면 읽지 않는다")
  list().onMore()
  await view.until(() => list().rows.length === 3, "더 보기")

  globalThis.document.visibilityState = "hidden"
  await step()
  assert.equal(calls.length, 2, "탭이 안 보이면 읽지 않는다")
  globalThis.document.visibilityState = "visible"

  broken = true
  await step()
  assert.deepEqual([list().rows.length, list().error, list().loading], [3, null, false], "못 읽어도 있던 줄은 둔다")
  broken = false
  done = true
  await step()
  assert.deepEqual(list().rows.map((r) => [r.jobId, r.status]), [[3, "completed"], [2, "completed"], [1, "completed"]])
  assert.equal(list().nextBefore, null)
  const after = calls.length
  await step()
  assert.equal(calls.length, after, "끝나면 멈춘다")
  view.unmount()
  mock.timers.reset()
})
