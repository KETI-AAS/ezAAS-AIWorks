import { describe, expect, it } from "vitest"

import { PROBLEM_OPTIONS } from "@/lib/register/inference-fields"
import { taskMismatchLine } from "@/lib/register/task-mismatch"
import { taskTypes } from "@/lib/registry-data"

describe("taskMismatchLine", () => {
  it("다르면 두 값을 한글로 함께 말한다", () => {
    expect(taskMismatchLine("Classification", "regression")).toBe(
      "고른 적용 과제 분류 · 추론 칸 문제 종류 회귀 — 서로 다릅니다. 홈 · 목록 배지는 적용 과제를 따릅니다",
    )
    expect(taskMismatchLine("Regression", "classification")).toBe(
      "고른 적용 과제 회귀 · 추론 칸 문제 종류 분류 — 서로 다릅니다. 홈 · 목록 배지는 적용 과제를 따릅니다",
    )
  })

  it("같거나 어느 칸이든 비었으면 말하지 않는다", () => {
    expect(taskMismatchLine("Classification", "classification")).toBeNull()
    expect(taskMismatchLine("Regression", "regression")).toBeNull()
    expect(taskMismatchLine("Classification", "")).toBeNull()
    expect(taskMismatchLine("", "regression")).toBeNull()
  })

  it("고르기 목록의 나머지 과제는 맞댈 문제 종류가 없어 말하지 않는다", () => {
    const others = taskTypes.filter((t) => t !== "Classification" && t !== "Regression")
    expect(others).toHaveLength(6)
    for (const task of others) for (const p of PROBLEM_OPTIONS) expect(taskMismatchLine(task, p.value)).toBeNull()
  })
})
