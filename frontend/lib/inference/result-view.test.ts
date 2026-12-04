import { expect, test } from "vitest"

import type { InferenceContract, InputField, OutputField } from "./contract"
import { resultViewOf } from "./result-view"

const num = (name: string): InputField => ({ name, dtype: "float", required: true })
const img: InputField = { name: "image", dtype: "image", required: true }
const plain: OutputField = { name: "load_ratio", kind: "value" }
const contract = (over: Partial<InferenceContract> = {}): InferenceContract => ({
  source: "engine", provenance: "real", versionId: 1, answerShape: "scalar", problemType: null,
  inputs: [num("회전수")], outputs: [plain], ...over,
})

test("회귀는 분류 화면으로 가지 않는다 — 출력에 라벨이 있어도 회귀", () => {
  const withLabels: OutputField = { ...plain, labels: ["0", "1"], probabilityOf: "1" }
  expect(resultViewOf(contract({ problemType: "regression", outputs: [withLabels] }), [0, 1])).toBe("regression")
  expect(resultViewOf(contract({ problemType: "regression" }), [])).toBe("regression")
})

test("이진 · 다중 분류는 분류 화면", () => {
  expect(resultViewOf(contract({ problemType: "binary_classification" }), [0, 1])).toBe("classification")
  expect(resultViewOf(contract({ problemType: "multiclass_classification" }), [2])).toBe("classification")
})

test("문제 종류가 없는 파일 모델은 파일 화면 · 모르는 종류는 파일이면 파일 아니면 표", () => {
  expect(resultViewOf(contract({ inputs: [img] }), [{ label: "a" }])).toBe("file")
  expect(resultViewOf(contract({ inputs: [img], problemType: "object_detection" }), [])).toBe("file")
  expect(resultViewOf(contract({ problemType: "object_detection" }), [1.5])).toBe("table")
})

test("문제 종류가 없어도 라벨 없는 출력에 숫자만 받았으면 회귀", () => {
  expect(resultViewOf(contract(), [72.4, 71, 70])).toBe("regression")
})

test("문제 종류가 없고 숫자가 아니거나 라벨이 있거나 값이 없으면 표", () => {
  expect(resultViewOf(contract(), [72.4, "높음"])).toBe("table")
  expect(resultViewOf(contract(), [72.4, null])).toBe("table")
  expect(resultViewOf(contract({ outputs: [{ ...plain, labels: ["0", "1"] }] }), [0, 1])).toBe("table")
  expect(resultViewOf(contract(), [])).toBe("table")
})
