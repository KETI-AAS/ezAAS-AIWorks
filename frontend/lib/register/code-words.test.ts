import { expect, test } from "vitest"

import { checkFieldWord, contractNoticeWord, modalityWord, noteWord, prepFailureWord, problemWord, taskWord } from "@/lib/register/code-words"
import { MODALITY_OPTIONS, PROBLEM_OPTIONS } from "@/lib/register/inference-fields"
import { taskTypes } from "@/lib/registry-data"

test("입력 종류 · 문제 종류는 2 단계 고르기 목록과 같은 말이다", () => {
  for (const o of MODALITY_OPTIONS) expect(modalityWord(o.value)).toBe(o.label)
  for (const o of PROBLEM_OPTIONS) expect(problemWord(o.value)).toBe(o.label)
  expect(modalityWord("tabular")).toBe("정형 데이터")
  expect(problemWord("classification")).toBe("분류")
})

test("읽기 알림 · 학습 계약 알림은 한국어, 모르는 코드는 코드 그대로", () => {
  expect(noteWord("annotation_file_missing")).toBe("AAS 에 적힌 첨부 표 파일을 찾지 못했습니다")
  expect(contractNoticeWord("train_contract.not_real")).toBe("실제 모델이 아니라 적지 않았습니다")
  expect(noteWord("annotation_new_thing")).toBe("annotation_new_thing")
  expect(contractNoticeWord("train_contract.new_thing")).toBe("train_contract.new_thing")
  expect(modalityWord("video")).toBe("video")
  expect(problemWord("")).toBe("")
})

test("올리기 검사 실패 코드: 아는 코드는 쉬운 말 · 모르는 코드는 null", () => {
  expect(prepFailureWord("prep.trial_failed")).toBe("시험으로 띄워 보지 못했습니다")
  expect(prepFailureWord("prep.build_failed")).toBe("모델이 쓰는 패키지를 설치하지 못했습니다")
  expect(prepFailureWord("prep.something_new")).toBeNull()
  expect(prepFailureWord(null)).toBeNull()
})

test("작업 종류: 고를 수 있는 값은 모두 한국어이고, 분류 · 회귀는 문제 종류와 같은 말, 모르는 값은 그대로", () => {
  for (const t of taskTypes) expect(taskWord(t), t).toMatch(/[가-힣]/)
  expect(taskWord("Classification")).toBe(problemWord("classification"))
  expect(taskWord("Regression")).toBe(problemWord("regression"))
  expect(taskWord("regression")).toBe("회귀")
  expect([taskWord("multiclass_classification"), taskWord("binary_classification")]).toEqual(["분류", "분류"])
  expect(taskWord("Something New")).toBe("Something New")
})

test("판정이 말하는 칸 키는 한국어, 도구 판은 「<도구> 판」, 모르는 키는 그대로", () => {
  // 엔진 prep 이 내는 missing.what · conflicts 키 전부(match · synthesize · output_dataset · output_match · order_gate)
  const engineKeys = ["file_extension", "ai_framework", "framework_version", "python_version", "modality", "input_names", "aidataset", "problem_type", "output_target", "output_names", "output_dimensions", "output_result_names", "output_labels", "class_labels", "input_order"]
  for (const key of engineKeys) expect(checkFieldWord(key), key).toMatch(/^[가-힣 ]+$/)
  expect(checkFieldWord("catboost_version")).toBe("catboost 판")
  expect(checkFieldWord("new_key")).toBe("new_key")
})
