// 못 보는 것: 브라우저 모양 · 구간을 눌러 듣기. 정적 그리기로 부품 testid 와 글 · 값만 본다.
// 견본 출처: 엔진 D:\AAS-DeployEngine\repository 커밋 24e046f 의 모델 답 꼴을 손으로 옮긴 값이다.
//  - deploy/images/bento-base/examples/squeezenet/entry.py:87-93 → {labels:[{label, probability}×5], width, height}
//  - deploy/images/bento-base/examples/silero_vad/entry.py:113-120 → {segments:[{start,end}], speech_seconds, duration_seconds, sample_rate}
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PredictionCards } from "@/components/inference/results/prediction-cards"
import type { OutputField } from "@/lib/inference/contract"

const names = ["tabby", "tiger cat", "Egyptian cat", "lynx", "doormat"]
const squeeze = {
  labels: [0.61, 0.22, 0.09, 0.05, 0.01].map((probability, i) => ({ label: names[i], probability })),
  width: 640,
  height: 480,
}
const silero = {
  segments: [
    { start: 0.5, end: 2.25 },
    { start: 4, end: 6.5 },
  ],
  speech_seconds: 4.25,
  duration_seconds: 8,
  sample_rate: 16000,
}
const value = (name: string): OutputField => ({ name, kind: "value" })

const render = (outputs: OutputField[], predictions: unknown[], source: "aas" | "engine") =>
  renderToStaticMarkup(createElement(PredictionCards, { outputs, predictions, inputFile: null, source }))
const count = (html: string, needle: string) => html.split(needle).length - 1

describe("PredictionCards 엔진 출처 · 칸 0", () => {
  it("SqueezeNet 답은 순위 라벨 다섯 줄과 width · height 값이고 JSON 덩이가 없다", () => {
    const html = render([], [squeeze], "engine")
    expect(html).toContain('data-testid="result-ranked-labels"')
    expect(count(html, "<li")).toBe(5)
    const at = names.map((n) => html.indexOf(`>${n}<`))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(html).toContain(">640<")
    expect(html).toContain(">480<")
    expect(html).not.toContain("<pre")
    expect(html).not.toContain("output-shape-note")
  })

  it("Silero 답은 구간 줄이 구간 수만큼이고 나머지 값이 나온다", () => {
    const html = render([], [silero], "engine")
    expect(count(html, 'data-testid="segment-row"')).toBe(2)
    for (const v of [">4.25<", ">8<", ">16000<"]) expect(html).toContain(v)
    expect(html).toContain("speech_seconds")
    expect(html).toContain("duration_seconds")
    expect(html).toContain("sample_rate")
    expect(html).not.toContain("<pre")
  })

  it("출력 이름만 있는 칸(value)도 같은 결과다", () => {
    const sq = render(["labels", "width", "height"].map(value), [squeeze], "engine")
    expect(count(sq, "<li")).toBe(5)
    expect(sq).toContain(">640<")
    const si = render(["segments", "speech_seconds", "duration_seconds", "sample_rate"].map(value), [silero], "engine")
    expect(count(si, 'data-testid="segment-row"')).toBe(2)
    expect(si).toContain(">16000<")
  })

  it("segments 가 빈 배열이고 이름이 segments 이면 찾은 구간이 없다고 보인다", () => {
    const html = render([], [{ ...silero, segments: [], speech_seconds: 0 }], "engine")
    expect(html).toContain('data-testid="segments-empty"')
    expect(html).not.toContain('data-testid="segment-row"')
  })

  it("낱값 예측이면 지금처럼 JSON 덩이로 보인다", () => {
    expect(render([], [1, 2], "engine")).toContain("<pre")
  })
})

describe("PredictionCards AAS 출처는 그대로", () => {
  it("칸이 0 이면 JSON 덩이다", () => {
    const html = render([], [squeeze], "aas")
    expect(html).toContain("<pre")
    expect(html).not.toContain("result-ranked-labels")
  })
  it("value 칸의 순위 꼴 값은 압축 JSON 글자로 보인다", () => {
    const html = render(["labels", "width", "height"].map(value), [squeeze], "aas")
    expect(html).not.toContain("result-ranked-labels")
    expect(html).toContain("&quot;label&quot;:&quot;tabby&quot;")
  })
})
