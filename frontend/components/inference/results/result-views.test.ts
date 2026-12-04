// 못 보는 것: 브라우저 모양 · 접힘 열기 · 쪽 넘김 눌러 보기. 정적 그리기로 글과 값만 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ClassResult } from "@/components/inference/results/class-result"
import { RegressionResult } from "@/components/inference/results/regression-result"
import type { InferenceContract } from "@/lib/inference/contract"

const contract = (over: Partial<InferenceContract> = {}): InferenceContract => ({
  source: "engine",
  provenance: "real",
  versionId: 1,
  answerShape: "scalar",
  problemType: "regression",
  inputs: [
    { name: "회전수", dtype: "float", required: true, unit: "rpm" },
    { name: "공급 전류", dtype: "float", required: true, unit: "A" },
  ],
  outputs: [{ name: "load_ratio", kind: "value", unit: "%", description: "설비 부하율 예측값" }],
  ...over,
})
const rec = (v: unknown) => ({ load_ratio: v })

describe("RegressionResult", () => {
  const render = (records: unknown[], sent: Parameters<typeof RegressionResult>[0]["sent"], c = contract()) =>
    renderToStaticMarkup(createElement(RegressionResult, { contract: c, records, sent }))

  it("한 줄이면 받은 숫자 그대로 하나와 단위 · 출력 칸 · 입력한 값을 그리고 분류 판정은 없다", () => {
    const html = render([rec(72.4180001)], { rows: [{ 회전수: 1480, "공급 전류": 12.6 }] })
    expect(html).toContain('data-testid="regression-single"')
    expect(html).toContain("72.4180001")
    expect(html).toContain("%")
    expect(html).toContain("load_ratio")
    expect(html).toContain("설비 부하율 예측값")
    expect(html).toContain("1480")
    expect(html).toContain("rpm")
    expect(html).not.toContain("regression-summary")
    for (const cls of ["result-sheet-verdict", "class-probabilities", "class-counts", "최종 판정"]) expect(html).not.toContain(cls)
  })

  it("199줄이면 개수 · 평균 · 최소 · 최대를 요약으로 그리고 정답이 없으면 오차 줄이 없다", () => {
    const records = Array.from({ length: 199 }, (_, i) => rec(70 + i * 0.02))
    const html = render(records, { rows: records.map(() => ({})) })
    // 요약 넷 칸만 잘라서 본다: 개수 199 · 평균은 유효 숫자 여섯으로 줄이고 원값은 title · 최소 70 · 최대 73.96
    const summary = html.slice(html.indexOf('data-testid="regression-summary"'), html.indexOf('data-testid="rounding-note"'))
    expect(summary).toContain(">199<")
    expect(summary).toContain('title="71.97999999999999">71.98<')
    expect(summary).toContain('title="70">70<')
    expect(summary).toContain('title="73.96">73.96<')
    expect(html).not.toContain("regression-errors")
    expect(html).toContain("값 분포 보기")
    expect(html).not.toContain("숫자가 아닌 답")
  })

  it("정답 열이 있으면 오차 지표 셋과 정답 · 오차 칸이 나오고 이름은 학습 화면 이름 표를 쓴다", () => {
    const records = [rec(10), rec(12), rec(9)]
    const html = render(records, { rows: [{}, {}, {}], answers: { column: "load_ratio", values: ["9", "12", ""] } })
    expect(html).toContain("regression-errors")
    expect(html).toContain("정답 있는 줄")
    expect(html).toContain("평균 절대 오차")
    expect(html).toContain("평균 제곱근 오차")
    expect(html).toContain("가장 큰 오차")
    expect(html).toContain('data-testid="answer-head"')
    // 줄 1 은 +1, 줄 2 는 0, 줄 3 은 정답이 비어 「—」
    expect(html).toContain(">+1<")
    expect(html.match(/data-testid="error-cell"/g)).toHaveLength(3)
  })

  it("정답 줄 수가 예측과 다르면 정답을 쓰지 않는다", () => {
    const html = render([rec(1), rec(2)], { rows: [{}, {}], answers: { column: "load_ratio", values: ["1"] } })
    expect(html).not.toContain("regression-errors")
    expect(html).not.toContain("answer-head")
  })

  it("숫자가 아닌 답은 요약에서 빼고 몇 줄인지 알린다", () => {
    const html = render([rec(1), rec("높음"), rec(3), rec(null)], null)
    expect(html).toContain("숫자가 아닌 답 2줄 — 요약에서 뺌")
  })
})

describe("ClassResult", () => {
  const classContract = contract({
    problemType: "binary_classification",
    outputs: [
      { name: "state", kind: "label", labelNames: { "0": { ko: "정상" }, "1": { ko: "고장" } } },
      { name: "p_fail", kind: "probability", probabilityOf: "1" },
    ],
  })
  const render = (records: unknown[], sent: Parameters<typeof ClassResult>[0]["sent"] = null) =>
    renderToStaticMarkup(createElement(ClassResult, { contract: classContract, records, sent }))

  it("한 줄이면 판정을 이름 표의 이름으로 그리고 확률 막대와 입력한 값을 곁들인다", () => {
    const html = render([{ state: 1, p_fail: 0.931 }], { rows: [{ 회전수: 1480 }] })
    expect(html).toContain("result-sheet-verdict")
    expect(html).toContain("고장 (1)")
    expect(html).toContain("93.1%")
    expect(html).toContain("「고장」일 확률")
    expect(html).toContain("1480")
  })

  it("여러 줄이면 라벨별 개수와 표를 그린다", () => {
    const html = render([{ state: 0, p_fail: 0.1 }, { state: 1, p_fail: 0.9 }, { state: 0, p_fail: 0.2 }])
    expect(html).toContain("class-counts")
    expect(html).toContain("정상 (0)")
    expect(html).toContain("2줄")
    expect(html).toContain("result-table")
  })
})
