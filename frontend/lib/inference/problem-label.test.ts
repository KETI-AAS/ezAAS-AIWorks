import { expect, test } from "vitest"

import { problemLabel, problemLabelView } from "./problem-label"

test("속 낱말은 숨기고 칸 이름만 보인다", () => {
  expect(problemLabel("prepare")).toBeNull()
  expect(problemLabel("readiness")).toBeNull()
  expect(problemLabel("readiness.missing.Torque [Nm]")).toBe("Torque [Nm]")
  expect(problemLabel("readiness.conflicts.Type")).toBe("Type")
  expect(problemLabel("InferenceInterface.Inputs")).toBe("InferenceInterface.Inputs")
  expect(problemLabel("")).toBeNull()
})

test("엔진 칸 키는 한글 이름표가 되고 고정폭이 아니다 · 이름표 없는 키와 AAS 자리는 자료라서 고정폭", () => {
  expect(problemLabelView("readiness.missing.ai_framework")).toEqual({ text: "도구", mono: false })
  expect(problemLabelView("readiness.conflicts.problem_type")).toEqual({ text: "문제 종류", mono: false })
  expect(problemLabelView("readiness.missing.tabular_x")).toEqual({ text: "tabular_x", mono: true })
  expect(problemLabelView("InferenceInterface/Inputs[2]/dtype")).toEqual({ text: "InferenceInterface/Inputs[2]/dtype", mono: true })
  expect(problemLabelView("prepare")).toBeNull()
})
