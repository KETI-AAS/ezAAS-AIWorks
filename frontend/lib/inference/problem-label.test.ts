import { expect, test } from "vitest"

import { problemLabel } from "./problem-label"

test("속 낱말은 숨기고 칸 이름만 보인다", () => {
  expect(problemLabel("prepare")).toBeNull()
  expect(problemLabel("readiness")).toBeNull()
  expect(problemLabel("readiness.missing.Torque [Nm]")).toBe("Torque [Nm]")
  expect(problemLabel("readiness.conflicts.Type")).toBe("Type")
  expect(problemLabel("InferenceInterface.Inputs")).toBe("InferenceInterface.Inputs")
  expect(problemLabel("")).toBeNull()
})
