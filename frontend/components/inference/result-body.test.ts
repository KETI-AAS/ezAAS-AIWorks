// 못 보는 것: 파일 결과를 실제로 받아 오는 길(FileResult 의 읽기) · 이력에서 고르기. 정적 그리기로 고르는 갈래만 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ProvenanceBadges, ResultBody, viewOfShown, type Shown } from "@/components/inference/result-body"
import type { InferenceContract } from "@/lib/inference/contract"

const shown = (over: Partial<Shown> = {}): Shown => ({
  resultId: 501,
  kind: "rows",
  predictions: [72.4],
  storageObjectId: null,
  json: {},
  ms: null,
  fromHistory: false,
  provenance: "real",
  ...over,
})
const tableContract: InferenceContract = {
  source: "engine",
  provenance: "real",
  versionId: 1,
  answerShape: "scalar",
  problemType: "regression",
  inputs: [{ name: "회전수", dtype: "float", required: true }],
  outputs: [{ name: "load_ratio", kind: "value" }],
}
const fileContract: InferenceContract = {
  ...tableContract,
  problemType: null,
  inputs: [{ name: "image", dtype: "image", required: true }],
  outputs: [{ name: "label", kind: "label", labels: ["a", "b"] }],
}

describe("ResultBody", () => {
  const body = (s: Shown, c: InferenceContract) => renderToStaticMarkup(createElement(ResultBody, { shown: s, contract: c, sent: null }))

  it("파일 입력 모델은 과제 이름과 상관없이 칸별 결과 부품으로 그린다", () => {
    const html = body(shown({ predictions: [{ label: 1 }] }), fileContract)
    expect(html).toContain("prediction-cards")
    expect(html).not.toContain("regression-single")
    expect(viewOfShown(shown(), fileContract)).toBe("file")
  })

  it("회귀 표 모델은 회귀 화면 · 본문이 없으면 안내 글 · 파일 결과가 표 모델이 아니면 저장 번호만 알린다", () => {
    expect(body(shown(), tableContract)).toContain("regression-single")
    expect(body(shown({ kind: "missing", predictions: [] }), tableContract)).toContain("result-missing")
    expect(body(shown({ kind: "file", predictions: [], storageObjectId: 9 }), fileContract)).toContain("result-file-notice")
  })
})

describe("ProvenanceBadges", () => {
  const badge = (provenance: unknown, fromHistory = false) =>
    renderToStaticMarkup(createElement(ProvenanceBadges, { shown: shown({ provenance, fromHistory }) }))

  it("출처 셋이 서로 다른 배지로 나오고, 예시와 모름에는 알림 글이 붙는다", () => {
    expect(badge("real")).toContain('data-provenance="real"')
    expect(badge("real")).not.toContain("provenance-note")
    expect(badge("simulated")).toContain("실제 모델이 낸 값이 아닙니다")
    expect(badge(undefined)).toContain('data-provenance="unknown"')
    expect(badge("real", true)).toContain("이력의 결과")
  })

  it("줄에 가짜 표시가 있으면 예시 자료 배지가 더 붙는다", () => {
    const html = renderToStaticMarkup(createElement(ProvenanceBadges, { shown: shown({ predictions: [{ fake: true }] }) }))
    expect(html).toContain("예시 자료(실제 아님)")
  })
})
