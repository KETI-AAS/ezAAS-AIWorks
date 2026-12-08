import { describe, expect, it } from "vitest"

import { taskWord } from "@/lib/register/code-words"
import { PROBLEM_OPTIONS } from "@/lib/register/inference-fields"
import { taskOfProblem } from "@/lib/register/task-of-problem"
import { taskOf } from "@/lib/registry/catalog-adapter"

describe("taskOfProblem — 문제 유형 하나에서 과제 낱말을 낸다", () => {
  it("회귀는 라벨과 상관없이 regression", () => {
    expect(taskOfProblem("regression", [])).toBe("regression")
    expect(taskOfProblem("regression", ["a", "b"])).toBe("regression")
  })

  it("분류는 라벨 둘이면 이진, 그 밖은 다중", () => {
    expect(taskOfProblem("classification", ["O", "P"])).toBe("binary_classification")
    expect(taskOfProblem("classification", ["a", "b", "c"])).toBe("multiclass_classification")
    expect(taskOfProblem("classification", [])).toBe("multiclass_classification")
  })

  it("문제 유형이 비었거나 모르는 값이면 빈 글(요청에 싣지 않는 쪽이 막는다)", () => {
    expect(taskOfProblem("", ["a", "b"])).toBe("")
    expect(taskOfProblem("clustering", [])).toBe("")
  })

  it("고를 수 있는 문제 유형은 모두 낱말이 나오고, 목록 · 배지 낱말(분류 · 회귀)로 되읽힌다", () => {
    for (const p of PROBLEM_OPTIONS) {
      const word = taskOfProblem(p.value, ["a", "b"])
      expect(word, p.value).not.toBe("")
      expect(taskWord(word), p.value).toBe(p.label)
      expect(taskOf(word), p.value).toBe(p.value === "classification" ? "Classification" : "Regression")
    }
  })
})
