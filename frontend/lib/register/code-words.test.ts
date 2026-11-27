import { expect, test } from "vitest"

import { contractNoticeWord, modalityWord, noteWord, prepFailureWord, problemWord } from "@/lib/register/code-words"
import { MODALITY_OPTIONS, PROBLEM_OPTIONS } from "@/lib/register/inference-fields"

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
