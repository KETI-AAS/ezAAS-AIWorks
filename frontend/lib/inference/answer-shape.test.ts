import { describe, expect, it } from "vitest"

import { fieldsForRecords, partKindOf } from "@/lib/inference/answer-shape"
import type { OutputField } from "@/lib/inference/contract"

// 견본 출처: 엔진 D:\AAS-DeployEngine\repository 커밋 24e046f 의 모델 답 꼴을 손으로 옮긴 값이다.
//  - deploy/images/bento-base/examples/squeezenet/entry.py:87-93 → {labels:[{label, probability}×5], width, height}
//  - deploy/images/bento-base/examples/silero_vad/entry.py:113-120 → {segments:[{start,end}], speech_seconds, duration_seconds, sample_rate}
const squeeze = {
  labels: [
    { label: "tabby", probability: 0.61 },
    { label: "tiger cat", probability: 0.22 },
    { label: "Egyptian cat", probability: 0.09 },
    { label: "lynx", probability: 0.05 },
    { label: "doormat", probability: 0.01 },
  ],
  width: 224,
  height: 224,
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

describe("fieldsForRecords", () => {
  it("엔진 출처 · 칸 0 · 객체 답이면 답의 열쇠로 value 칸을 세운다", () => {
    expect(fieldsForRecords([], [squeeze], "engine")).toEqual([value("labels"), value("width"), value("height")])
    expect(fieldsForRecords([], [silero], "engine").map((o) => o.name)).toEqual(["segments", "speech_seconds", "duration_seconds", "sample_rate"])
  })
  it("열쇠는 첫 예측부터 처음 나온 순서이고 뒤 예측의 새 열쇠는 뒤에 붙는다", () => {
    const got = fieldsForRecords([], [{ b: 1, a: 2 }, { a: 3, c: 4 }], "engine")
    expect(got.map((o) => o.name)).toEqual(["b", "a", "c"])
  })
  it("AAS 출처면 칸이 0 이어도 세우지 않는다", () => {
    expect(fieldsForRecords([], [squeeze], "aas")).toEqual([])
  })
  it("출력 칸이 있으면 그대로 둔다", () => {
    const given = [{ name: "labels", kind: "label" }]
    expect(fieldsForRecords(given, [squeeze], "engine")).toBe(given)
  })
  it("예측에 객체가 아닌 것(낱값 · 배열)이 섞이면 세우지 않는다", () => {
    expect(fieldsForRecords([], [1, 2], "engine")).toEqual([])
    expect(fieldsForRecords([], [squeeze, [1]], "engine")).toEqual([])
  })
})

describe("partKindOf", () => {
  it("엔진 출처 value 칸의 값이 순위 라벨 꼴이면 label, 구간 꼴이면 segments", () => {
    expect(partKindOf(value("labels"), squeeze.labels, "engine")).toBe("label")
    expect(partKindOf(value("segments"), silero.segments, "engine")).toBe("segments")
    expect(partKindOf(value("whatever"), silero.segments, "engine")).toBe("segments")
  })
  it("빈 배열은 이름이 segments 일 때만 segments, 다른 이름이면 value 그대로", () => {
    expect(partKindOf(value("segments"), [], "engine")).toBe("segments")
    expect(partKindOf(value("items"), [], "engine")).toBe("value")
  })
  it("낱값 · 모르는 객체 · 모르는 배열은 value 그대로", () => {
    expect(partKindOf(value("width"), 224, "engine")).toBe("value")
    expect(partKindOf(value("x"), { a: 1 }, "engine")).toBe("value")
    expect(partKindOf(value("x"), [{ a: 1 }], "engine")).toBe("value")
  })
  it("AAS 출처 · probability · label 등 다른 kind 는 바꾸지 않는다", () => {
    expect(partKindOf(value("labels"), squeeze.labels, "aas")).toBe("value")
    expect(partKindOf(value("segments"), [], "aas")).toBe("value")
    expect(partKindOf({ name: "p", kind: "probability" }, squeeze.labels, "engine")).toBe("probability")
    expect(partKindOf({ name: "l", kind: "label" }, silero.segments, "engine")).toBe("label")
    expect(partKindOf({ name: "s", kind: "segments" }, squeeze.labels, "engine")).toBe("segments")
  })
})
