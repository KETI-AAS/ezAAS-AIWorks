import { expect, test } from "vitest"

import { clockText, parseBoxes, parseRankedLabels, parseSegments, toPixelBoxes } from "./box-format"

test("세 가지 상자 모양과 이름 · 점수 이름을 같은 모양으로 읽는다", () => {
  const p = parseBoxes([
    { x1: 10, y1: 20, x2: 110, y2: 220, label: "scratch", score: 0.9 },
    { x: 5, y: 6, width: 100, height: 50, class: 3, confidence: 0.5 },
    [1, 2, 30, 40],
  ])
  expect(p).toEqual({
    ok: true,
    relative: false,
    boxes: [
      { x1: 10, y1: 20, x2: 110, y2: 220, label: "scratch", score: 0.9 },
      { x1: 5, y1: 6, x2: 105, y2: 56, label: "3", score: 0.5 },
      { x1: 1, y1: 2, x2: 30, y2: 40, label: "", score: null },
    ],
  })
})

test("좌표가 모두 0~1 이면 이미지 크기를 곱하고, 하나라도 넘으면 픽셀로 둔다", () => {
  const rel = parseBoxes([{ x1: 0.1, y1: 0.2, x2: 0.5, y2: 1, label: "a" }])
  if (!rel.ok) throw new Error("읽혀야 한다")
  expect(rel.relative).toBe(true)
  expect(toPixelBoxes(rel, 200, 100)[0]).toMatchObject({ x1: 20, y1: 20, x2: 100, y2: 100 })
  const px = parseBoxes([{ x1: 0.1, y1: 0.2, x2: 0.5, y2: 1.5 }])
  expect(px).toMatchObject({ ok: true, relative: false })
})

test("모르는 모양은 읽지 않는다: 상자도 구간도", () => {
  expect(parseBoxes("x")).toEqual({ ok: false })
  expect(parseBoxes([{ x1: 1, y1: 2, x2: "3", y2: 4 }])).toEqual({ ok: false })
  expect(parseBoxes([[1, 2, 3]])).toEqual({ ok: false })
  expect(parseBoxes([])).toEqual({ ok: true, boxes: [], relative: false })
  expect(parseSegments([{ start: 0, end: 1.5, text: "안녕" }])).toEqual([{ start: 0, end: 1.5, text: "안녕" }])
  expect(parseSegments([{ start: 0, end: 1 }])).toEqual([{ start: 0, end: 1, text: "" }])
  expect(parseSegments([{ start: 0, end: 1, text: 3 }])).toBeNull()
  expect(parseSegments([{ start: 0 }])).toBeNull()
})

test("순위 라벨: 시험 모델의 답을 순서대로 읽고, 모르는 모양은 null", () => {
  expect(parseRankedLabels([{ label: "tabby", probability: 0.6 }, { name: "tiger", score: 0.2 }])).toEqual([
    { label: "tabby", probability: 0.6 },
    { label: "tiger", probability: 0.2 },
  ])
  expect(parseRankedLabels([{ probability: 0.6 }])).toBeNull()
  expect(parseRankedLabels("tabby")).toBeNull()
  expect(parseRankedLabels([])).toBeNull()
})

test("시각 글자: 소수 한 자리로 먼저 반올림하고 60초가 되면 분으로 올린다", () => {
  expect(clockText(0)).toBe("0:00.0")
  expect(clockText(1.5)).toBe("0:01.5")
  expect(clockText(59.96)).toBe("1:00.0")
  expect(clockText(59.94)).toBe("0:59.9")
  expect(clockText(125.25)).toBe("2:05.3")
})
