// 한 번에 한 물음의 순서 · 이동 · 띠(순수). 값은 다루지 않고 「채워졌나」만 넘겨서 본다(그 판정은 화면이 값에서 만든다).
import { describe, expect, it } from "vitest"

import {
  ACTIVE,
  activeFor,
  LAST_QUESTION,
  PROBLEM_QUESTION,
  QUESTIONS,
  advance,
  answeredBefore,
  back,
  bandOf,
  canNext,
  firstOf,
  inferenceReady,
  nextOf,
  positionIn,
  reopen,
  skip,
  type QuestionId,
  type Ready,
} from "@/lib/register/question-flow"

const ready = (done: QuestionId[]): Ready => Object.fromEntries(QUESTIONS.map((q) => [q.id, done.includes(q.id)])) as Ready
const all = ready(QUESTIONS.map((q) => q.id))
const none = ready([])

describe("한 번에 한 물음", () => {
  it("순서는 AAS 넷 → 모델 넷 → 데이터셋 셋 → 맨 끝 AI 페어 공개 범위 하나로 열두 물음이고 대조(D3)는 목록에만 있다", () => {
    expect(ACTIVE.map((q) => q.id)).toEqual(["A1", "A2", "A3", "A4", "M1", "M2", "M3", "M4", "D1", "D2", "D4", "P1"])
    expect(QUESTIONS.find((q) => q.id === "D3")?.enabled).toBe(false)
    expect(LAST_QUESTION).toBe("P1")
  })

  it("채워지지 않은 물음에서는 다음으로 못 가고 그대로 있다", () => {
    expect(canNext("A2", none)).toBe(false)
    expect(advance("A2", none)).toBe("A2")
    expect(advance("A2", ready(["A2"]))).toBe("A3")
  })

  it("끝 물음에는 다음이 없다 — 검토로 간다", () => {
    expect(nextOf("D4")).toBe("P1")
    expect(nextOf("P1")).toBeNull()
    expect(canNext("P1", all)).toBe(false)
    expect(advance("P1", all)).toBe("P1")
  })

  it("고치기: 그 물음이 다시 열리고 뒤 물음은 접힌다(위에 남는 줄이 줄어든다)", () => {
    expect(answeredBefore("D2")).toEqual(["A1", "A2", "A3", "A4", "M1", "M2", "M3", "M4", "D1"])
    expect(reopen("A3")).toBe("A3")
    expect(answeredBefore("A3")).toEqual(["A1", "A2"])
    expect(answeredBefore("A1")).toEqual([])
  })

  it("고친 뒤 다음을 누르면 한 칸씩 다시 내려간다 — 채워 둔 물음은 그대로 지나간다", () => {
    let at = reopen("A3")
    at = advance(at, all)
    expect(at).toBe("A4")
    expect(advance(at, all)).toBe("M1")
  })

  it("이전은 바로 앞 물음이고 묶음의 첫 물음에서는 앞 묶음의 끝 물음으로 넘어간다", () => {
    expect(back("A3")).toBe("A2")
    expect(back("M1")).toBe("A4")
    expect(back("D1")).toBe("M4")
    expect(back("A1")).toBe("A1")
  })

  it("넘기기는 선택 물음에서만 된다 — 파이썬 판은 엔진이 실행 이미지를 고르는 데 쓰므로 넘길 수 없다", () => {
    expect(skip("M2")).toBe("M2")
    expect(skip("M1")).toBe("M1")
    expect(skip("D2")).toBe("D2")
    expect(QUESTIONS.filter((q) => q.optional).map((q) => q.id)).toEqual(["ME", "MR", "MO"])
  })

  it("파이썬 판은 채워져야 다음으로 간다(선택 물음이 아니다)", () => {
    expect(canNext("M2", none)).toBe(false)
    expect(canNext("M2", ready(["M2"]))).toBe(true)
  })

  it("띠: 끝낸 묶음은 완료, 지금 묶음만 몇 번째 물음인지, 뒤 묶음은 이름만", () => {
    expect(bandOf("M2")).toEqual([
      { group: "aas", state: "done", position: null, total: 4 },
      { group: "model", state: "current", position: 2, total: 4 },
      { group: "dataset", state: "later", position: null, total: 3 },
      { group: "pair", state: "later", position: null, total: 1 },
    ])
    expect(bandOf("A1").map((b) => b.state)).toEqual(["current", "later", "later", "later"])
    expect(bandOf("D4").map((b) => b.state)).toEqual(["done", "done", "current", "later"])
    expect(positionIn("D4")).toEqual({ position: 3, total: 3 })
    expect(bandOf("P1").map((b) => b.state)).toEqual(["done", "done", "done", "current"])
  })

  it("끝낸 묶음 이름을 누르면 그 묶음의 첫 물음으로 간다", () => {
    expect(firstOf("aas")).toBe("A1")
    expect(firstOf("model")).toBe("M1")
    expect(firstOf("dataset")).toBe("D1")
  })

  it("「문제 종류로 돌아가기」 는 문제 종류 물음을 연다", () => {
    expect(PROBLEM_QUESTION).toBe("A4")
    expect(reopen(PROBLEM_QUESTION)).toBe("A4")
    expect(answeredBefore(PROBLEM_QUESTION)).toEqual(["A1", "A2", "A3"])
  })

  it("모르는 물음이나 꺼 둔 물음을 고치려 하면 첫 물음으로 돌아간다", () => {
    expect(reopen("D3")).toBe("A1")
  })

  it("올리기 방법을 고르면 그 방법의 물음만 모델 묶음에 끼고, 라이브러리 목록은 실행 코드를 올렸을 때만 나온다(0237)", () => {
    const model = (path: "zip" | "files", hasEntry = false) => activeFor({ path, hasEntry }).filter((q) => q.group === "model").map((q) => q.id)
    expect(model("zip")).toEqual(["M1", "MZ", "M2", "M3", "M4"])
    expect(model("files")).toEqual(["M1", "MF", "ME", "M2", "M3", "M4"])
    expect(model("files", true)).toEqual(["M1", "MF", "ME", "MR", "M2", "M3", "M4"])
    // 기준 입력 · 답은 데이터셋 파일 물음 바로 뒤(0237 B-①)
    expect(activeFor({ path: "files", hasEntry: false }).filter((q) => q.group === "dataset").map((q) => q.id)).toEqual(["D1", "MI", "MO", "D2", "D4"])
    expect(activeFor({ path: "zip", hasEntry: false }).filter((q) => q.group === "dataset").map((q) => q.id)).toEqual(["D1", "D2", "D4"])
    const files = activeFor({ path: "files", hasEntry: false })
    expect(skip("ME", files)).toBe("M2")
    expect(back("D2", files)).toBe("MO")
    expect(bandOf("MI", files)[2]).toEqual({ group: "dataset", state: "current", position: 2, total: 5 })
  })

  it("추론 칸 다섯은 세 물음으로 나뉘어 물음마다 따로 채워졌는지 본다", () => {
    const base = { modality: "", outputTarget: "", outputNames: [], problem: "", classValues: [] }
    expect(inferenceReady(base)).toEqual({ A2: false, A3: false, A4: false })
    expect(inferenceReady({ ...base, modality: "tabular", outputTarget: "label", outputNames: ["label", "prob"] })).toEqual({ A2: true, A3: true, A4: false })
    // 분류인데 분류 값이 비면 문제 종류 물음이 막힌다. 회귀는 분류 값 없이 된다
    expect(inferenceReady({ ...base, problem: "classification" }).A4).toBe(false)
    expect(inferenceReady({ ...base, problem: "classification", classValues: ["O", "P"] }).A4).toBe(true)
    expect(inferenceReady({ ...base, problem: "regression" }).A4).toBe(true)
    // 출력 이름이 서비스 규칙(겹침 금지)을 어기면 그 물음만 막힌다
    expect(inferenceReady({ ...base, modality: "tabular", outputTarget: "a", outputNames: ["a", "a"] })).toMatchObject({ A2: true, A3: false })
  })
})
