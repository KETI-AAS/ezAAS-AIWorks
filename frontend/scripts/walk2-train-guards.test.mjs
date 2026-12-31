// 학습 흐름의 실패 까닭과 결과 숫자(카드 0371 · 검수 회차 2 의 2 · 36번).  node --test scripts/walk2-train-guards.test.mjs
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"

import { mount, where } from "./hook-runner.mjs"
import { fakeWindow, jobs, load, nav, textOf } from "./screen-support.mjs"

const { TrainRunStatus } = await load("components/deploy-engine/training/train-run-status.tsx")
const { TrainResultPanel } = await load("components/deploy-engine/training/train-result-panel.tsx")
const { inputErrorLine, reasonClock } = await load("lib/training/failure-reason.ts")

beforeEach(() => {
  fakeWindow()
  nav.search = ""
  jobs.value = { upsertJob: () => {} }
  globalThis.EventSource = class {
    addEventListener() {}
    close() {}
  }
})

/** 주소에 든 글 → 답. 없는 주소는 404. */
function serve(answers) {
  globalThis.fetch = async (url) => {
    const key = Object.keys(answers).find((k) => String(url).includes(k))
    return key ? Response.json(answers[key]) : Response.json({ error: { code: "x", message: "없음" } }, { status: 404 })
  }
}


test("2번: 실패한 학습은 출력의 「입력 오류:」 줄을 실패 글 아래에 보이고, 그런 줄이 없으면 더하지 않는다", async () => {
  const reason = "입력 오류: 시험용 까닭"
  const line = (seq, text) => ({ seq, at: "2026-01-02T03:04:05Z", attempt: 1, origin: "container", text })
  const shown = async (lines) => {
    serve({ "train-runs/3/logs": { lines, more: false, truncated: false, dropped_lines: 0 }, "train-runs/3": { job_id: 3, status: "failed", error: { code: "x" } } })
    const view = mount(TrainRunStatus, { jobId: 3 })
    const child = await view.until(() => view.find(where((el) => el.type?.name === "FailureReason")), "실패 까닭 자리")
    const inner = mount(child.type, child.props)
    await inner.settle()
    const found = inner.find(where((el) => el.props["data-testid"] === "train-failure-reason"))
    inner.unmount()
    view.unmount()
    return found?.props.children
  }
  assert.equal(await shown([line(1, "시작"), line(2, `  ${reason}`), line(3, "끝")]), reason)
  assert.equal(await shown([line(1, "Traceback"), line(2, "ValueError: x")]), undefined)
})

test("2번: 실패 상태가 출력 줄보다 먼저 와도 이어 읽어 까닭을 찾고, 끝난 출력은 다시 읽지 않는다", async () => {
  reasonClock.sleep = async () => {}
  const asked = []
  const answers = (...pages) => {
    asked.length = 0
    globalThis.fetch = async (url) => {
      asked.push(String(url))
      return Response.json({ more: false, lines: [], ...(pages[asked.length - 1] ?? pages.at(-1)) })
    }
  }
  const late = { seq: 2, text: "입력 오류: 늦은 줄" }
  answers({ finished: false, lines: [{ seq: 1, text: "시작" }] }, { finished: true, lines: [late] })
  assert.equal(await inputErrorLine(3), late.text)
  assert.match(asked[1], /after=1&/)
  answers({ finished: true })
  assert.equal(await inputErrorLine(3), null)
  assert.equal(asked.length, 1)
  answers({ finished: false })
  assert.equal(await inputErrorLine(3), null)
  assert.equal(asked.length, 6, "횟수를 정해 그만둔다")
})

const report = {
  run: { train_run_id: 8, status: "succeeded" },
  model_file: { found_by: "real", file_state: "present", file_name: "model.cbm", size_bytes: 10751800 },
  events: [],
}

test("36번: 모델 파일 크기는 MB 로", async () => {
  serve({ "train-runs/8/report": report })
  const view = mount(TrainResultPanel, { jobId: 8, status: "succeeded" })
  const download = await view.until(() => view.find(where((el) => el.type?.name === "Download")), "내려받기 자리")
  const inner = mount(download.type, download.props)
  const size = textOf(inner.find(where((el) => el.type === "p")))
  assert.match(size, /^model\.cbm · 10\.75 MB/)
  assert.doesNotMatch(size, /10751800|바이트/)
  inner.unmount()
  view.unmount()
})
