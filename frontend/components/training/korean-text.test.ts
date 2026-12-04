import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { beforeAll, describe, expect, it } from "vitest"

import { latinTexts, visibleTexts } from "./korean-text-scan"

// 학습 화면 글은 한글만 쓴다(고유명사 예외 — korean-text-scan.ts 의 ALLOWED_NAMES). 단계 틀(작업대 · 단계 줄 · 연결 전 단계)과 1 · 6 · 7단계 파일의
// JSX 글 · 글 속성 값에서 라틴 글자를 훑는다. 파일 셋으로 나뉘어 있던 것을 하나로 모았다(파서를 한 번만 올림).
// 못 보는 것: 엔진이 준 값(모델 이름 · 오류 문구)이 화면에 실리는 자리의 글.
const STEP_FILES = [
  "train-workbench.tsx",
  "training-stepper.tsx",
  "train-pending-steps.tsx",
  "model-selection-step.tsx",
  "model-selection-card.tsx",
  "training-run-step.tsx",
  ...readdirSync(__dirname).filter((f) => /^run-.*\.tsx$/.test(f)),
  "result-step.tsx",
  "result-compare.tsx",
  "train-verdict.tsx",
  "train-download.tsx",
  "train-output.tsx",
  "train-log.tsx",
]

const read = (f: string) => readFileSync(path.join(__dirname, f), "utf-8")

describe("학습 화면 글", () => {
  // 처음 한 번 파서를 데운다 — 첫 파일의 시험 시간에 파서 올리는 시간이 섞이지 않게.
  beforeAll(() => {
    visibleTexts("const a = <b>데움</b>")
  })

  it("6단계 파일은 틀 + 절 여덟이 다 훑는 목록에 있다", () => {
    expect(STEP_FILES.filter((f) => /^run-.*\.tsx$/.test(f)).length).toBeGreaterThanOrEqual(8)
  })

  it.each(STEP_FILES)("%s 의 화면 글에 라틴 글자가 없다", (file) => {
    expect(latinTexts(read(file))).toEqual([])
  })

  it("훑는 틀이 비어 있지 않다 — 파일들에서 모은 화면 글이 충분하다", () => {
    const seen = STEP_FILES.reduce((n, f) => n + visibleTexts(read(f)).length, 0)
    expect(seen).toBeGreaterThan(80)
  })

  it("훑는 틀은 영어 글을 실제로 잡아낸다", () => {
    const src = `const a = <div title="Hello"><b>한글</b>{"English"}<i>{x ? "ok" : "좋음"}</i></div>`
    expect(visibleTexts(src)).toEqual(["Hello", "한글", "English", "ok", "좋음"])
  })
})
