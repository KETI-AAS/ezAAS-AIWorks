// 엔진 엇갈림 꼴(3f1add4 prep/match.py · gates.py · output_match.py)을 손으로 옮긴 표본으로 본다. 엔진이 꼴을 바꾸면 이 시험은
// 모른다 — 실제 엔진 응답은 끝 시험 · 검증의 실측(output_names 표본은 73 검증 판 5 의 엔진 값 그대로)이 본다.
import { expect, test } from "vitest"

import { conflictText } from "./conflict-text"

test("엇갈림 꼴마다 엔진 값을 그대로 싣고, 모르는 꼴은 원값 JSON 이다", () => {
  expect(conflictText({ aas: ".onnx", file: ".pkl", chosen: "file" })).toBe(
    "AAS 신고값과 파일 실측이 다르다 — AAS: .onnx · 파일: .pkl · 채택: 파일.",
  )
  expect(conflictText({ aas: "3.11", registry: "3.12", chosen: "aas" })).toBe(
    "AAS 신고값과 등록 화면 값이 다르다 — AAS: 3.11 · 등록 화면: 3.12 · 채택: AAS.",
  )
  expect(conflictText({ file: ["1.5.2"], installed: "1.9.1", chosen: "installed" })).toBe(
    '파일에 적힌 판과 AI 엔진에 설치된 판이 다르다 — 파일: ["1.5.2"] · 설치: 1.9.1 · 채택: 설치된 판.',
  )
  expect(conflictText({ target: "Machine failure", source: "target_variable", answer_keys: ["machine_failure"] })).toBe(
    '타깃 이름이 답의 열쇠에 없다 — 타깃: Machine failure(출처 target_variable) · 답의 열쇠: ["machine_failure"].',
  )
  expect(conflictText({ declared: ["failure_flag"], answer_keys: ["machine_failure"], absent: ["failure_flag"], undescribed: [] })).toBe(
    '명판의 출력 이름과 답의 열쇠가 맞지 않다 — 명판: ["failure_flag"] · 답의 열쇠: ["machine_failure"] · ' +
      '답에 없는 이름: ["failure_flag"] · 명판 설명이 없는 열쇠: [].',
  )
  expect(conflictText({ target: "machine_failure", labels: ["0", "1"] })).toBe(
    '분류 답 값이 클래스 목록 밖이다 — 타깃: machine_failure · 클래스: ["0","1"].',
  )
  // 아는 꼴에 열쇠 하나가 더 붙어도 모르는 꼴이다 — 아는 열쇠만 골라 읽지 않는다
  expect(conflictText({ aas: "a", file: "b", chosen: "file", extra: 1 })).toBe(
    '모르는 꼴 — AI 엔진 원값 그대로: {"aas":"a","file":"b","chosen":"file","extra":1}',
  )
})
