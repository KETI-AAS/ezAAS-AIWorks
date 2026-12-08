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
    '타깃 이름이 모델 출력 키에 없다 — 타깃: Machine failure(출처 target_variable) · 모델 출력 키: ["machine_failure"].',
  )
  expect(conflictText({ declared: ["failure_flag"], answer_keys: ["machine_failure"], absent: ["failure_flag"], undescribed: [] })).toBe(
    'AAS 의 출력 이름과 모델 출력 키가 맞지 않다 — AAS: ["failure_flag"] · 모델 출력 키: ["machine_failure"] · ' +
      '모델 출력에 없는 이름: ["failure_flag"] · AAS 에 설명이 없는 출력 키: [].',
  )
  expect(conflictText({ target: "machine_failure", labels: ["0", "1"] })).toBe(
    '분류 답 값이 클래스 목록 밖이다 — 타깃: machine_failure · 클래스: ["0","1"].',
  )
  // 아는 꼴에 열쇠 하나가 더 붙어도 모르는 꼴이다 — 아는 열쇠만 골라 읽지 않는다
  expect(conflictText({ aas: "a", file: "b", chosen: "file", extra: 1 })).toBe(
    '모르는 꼴 — AI 엔진 원값 그대로: {"aas":"a","file":"b","chosen":"file","extra":1}',
  )
})

test("직접 고친 도구가 파일과 다른 꼴 · 입력 순서 꼴도 원값 JSON 이 아니라 글이다", () => {
  expect(conflictText({ aas: "scikit-learn 1.7", file: "catboost", chosen: "file", override: "onnx" })).toBe(
    "직접 고친 값과 파일 실측이 다르다 — AAS: scikit-learn 1.7 · 직접 고친 값: onnx · 파일: catboost · 채택: 파일.",
  )
  expect(conflictText({ aas: null, file: "catboost", chosen: "file", override: "onnx" })).toContain("AAS: 없음 · ")
  expect(conflictText({ positions: [0, 2], placed: ["온도", "압력"], candidates: [["압력"], ["온도", "속도"]] })).toBe(
    "모델 파일이 받는 입력 순서가 선언과 다르다 — 1번째 자리: 지금 온도, 맞을 수 있는 칸 압력 · 3번째 자리: 지금 압력, 맞을 수 있는 칸 온도, 속도.",
  )
  const seven = [0, 1, 2, 3, 4, 5, 6]
  expect(conflictText({ positions: seven, placed: seven.map(String), candidates: seven.map(() => ["x"]) })).toContain("5번째 자리: 지금 4, 맞을 수 있는 칸 x · 그 밖 2자리.")
  // 자리 수가 서로 다르면 모르는 꼴 — 빈 칸을 메워 읽지 않는다
  expect(conflictText({ positions: [0, 1], placed: ["a"], candidates: [["b"]] })).toContain("모르는 꼴")
})
