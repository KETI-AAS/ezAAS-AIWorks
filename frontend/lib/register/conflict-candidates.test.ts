import { expect, test } from "vitest"

import { candidatesOf, fixedSummary, otherModelReason, sameChoice } from "./conflict-candidates"

// 3100 에서 실제로 난 두 판정(12-07): 다른 모델(.pkl 을 .cbm AAS 에) · 프레임워크만 다름(AAS scikit-learn, 파일 CatBoost)
const OTHER_MODEL = {
  output_names: { absent: ["A1523"], declared: ["A1523"], answer_keys: ["machine_failure"], undescribed: ["machine_failure"] },
  output_target: { source: "annotation", target: "A1523", answer_keys: ["machine_failure"] },
  file_extension: { aas: ".cbm", file: ".pkl", chosen: "file" },
}
const TOOL_ONLY = { ai_framework: { aas: "scikit-learn 1.7", file: "catboost", chosen: "file" } }
const HINTS = { target: "A1523", labels: ["0", "1"], columns: ["LOT_ID", "A1523"], fileLabels: [] }
const view = (list: ReturnType<typeof candidatesOf>) => list.map((c) => [c.text, c.sources])

test("다른 모델 판정: 확장자가 다르거나 출력 키가 하나도 안 맞을 때만", () => {
  expect(otherModelReason(OTHER_MODEL)).toBe(
    "AAS 의 파일 형식은 .cbm 인데 올린 모델 파일은 .pkl 입니다. AAS 의 출력 이름(A1523)이 모델이 낸 키(machine_failure)에 하나도 없습니다.",
  )
  expect(otherModelReason(TOOL_ONLY)).toBeNull() // 고쳐 저장하면 지나가는 길
  expect(otherModelReason({ output_names: { declared: ["a", "b"], answer_keys: ["b"], absent: ["a"] } })).toBeNull() // 하나는 맞음
  expect(otherModelReason({ output_names: { declared: [], answer_keys: ["b"], absent: [] } })).toBeNull()
  expect(otherModelReason(null)).toBeNull()
})

test("후보: 모델이 낸 키 · AAS(첨부 주석) · 데이터셋 값을 출처와 함께, 같은 값은 한 줄", () => {
  expect(view(candidatesOf("output_target", OTHER_MODEL, HINTS))).toEqual([
    ["machine_failure", ["모델이 낸 답에서"]],
    ["A1523", ["첨부 주석 파일에서", "데이터셋 정보에서"]],
  ])
  expect(view(candidatesOf("ai_framework", TOOL_ONLY))).toEqual([
    ["CatBoost", ["모델 파일에서"]],
    ["scikit-learn", ["AAS 에서"]],
  ])
  expect(view(candidatesOf("outputs", { output_dimensions: { aas: ["x"], registry: ["y"], chosen: "aas" } }))).toEqual([
    ["x", ["AAS 에서"]],
    ["y", ["등록 화면에서"]],
  ])
  expect(view(candidatesOf("class_labels", { output_labels: { target: "t", labels: ["0", "1"] } }, HINTS))).toEqual([
    ["0, 1", ["AAS 에서", "데이터셋 정보에서"]],
  ])
  expect(view(candidatesOf("modality", { modality: { aas: "image", registry: "tabular", chosen: "aas" } }))).toEqual([
    ["이미지(image)", ["AAS 에서"]],
    ["표(tabular)", ["등록 화면에서"]],
  ])
})

test("뜻을 적어도 고른 출력 이름 후보는 그대로다", () => {
  const rows = (meaning: string) => ({ field: "outputs" as const, rows: [{ name: "a", meaning }] })
  expect(sameChoice(rows(""), rows("예측"))).toBe(true)
})

test("접힌 한 줄: 고친 값과 원래 AAS 값", () => {
  expect(fixedSummary([{ field: "ai_framework", value: "catboost", aasValue: "scikit-learn 1.7", conflict: "ai_framework", actor: 7, at: null }])).toBe(
    "직접 고친 칸 1개 — 도구 CatBoost (AAS 값은 scikit-learn 1.7)",
  )
})
