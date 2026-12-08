import { describe, expect, it } from "vitest"

import type { AasHyperparameters } from "./aas-hyperparameters"
import { paramSourceText, prefillError, prefillParams } from "./param-origin"
import { paramFields } from "./params"

// 처음 값 · 칸 출처 · 열자마자 보이는 범위 오류. 못 보는 것: 칸에 놓이는 자리(화면 시험이 본다).
const CAT = paramFields([
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
  { name: "learning_rate", type: "float", default: 0.05, minimum: 0.001, maximum: 1 },
  { name: "l2_leaf_reg", type: "float", default: 3, minimum: 0, maximum: 100 },
  { name: "border_count", type: "int", default: 254, minimum: 1, maximum: 65535 },
])
const FROM = "AIModelNameplate / AITypeSpecificInformation / Hyperparameter / Hyperparameter"
const found = (values: Record<string, string>, skipped = 0): AasHyperparameters => ({ kind: "found", values, from: FROM, skipped })
const field = (name: string) => CAT.find((f) => f.name === name)!

describe("처음 값", () => {
  it("AAS 에 있는 칸 넷은 AAS 값 그대로, 없는 칸은 엔진 기본값 — 칸마다 출처가 갈린다", () => {
    const p = prefillParams(CAT, found({ iterations: "300", depth: "4", learning_rate: "0.08", l2_leaf_reg: "5" }))
    expect(p.texts).toEqual({ iterations: "300", depth: "4", learning_rate: "0.08", l2_leaf_reg: "5", border_count: "254" })
    expect(Object.entries(p.origins).map(([k, o]) => [k, o.source])).toEqual([
      ["iterations", "aas"],
      ["depth", "aas"],
      ["learning_rate", "aas"],
      ["l2_leaf_reg", "aas"],
      ["border_count", "default"],
    ])
    expect(p.notes).toEqual([])
  })

  it("AAS 를 못 읽었으면 모두 엔진 기본값이고 그 까닭이 한 줄 남는다", () => {
    const p = prefillParams(CAT, { kind: "none", reason: "까닭 글" })
    expect(p.texts.iterations).toBe("500")
    expect(Object.values(p.origins).every((o) => o.source === "default")).toBe(true)
    expect(p.notes).toEqual(["까닭 글"])
  })

  it("엔진 칸이 아닌 AAS 이름은 쓰지 않고 이름을 알린다", () => {
    const p = prefillParams(CAT, found({ depth: "4", max_bin: "64" }))
    expect(p.texts.depth).toBe("4")
    expect(p.texts).not.toHaveProperty("max_bin")
    expect(p.notes).toEqual(["모델 AAS 학습 설정 값 가운데 1개는 이 알고리즘의 칸이 아니어서 쓰지 않았습니다."])
    expect(prefillParams(CAT, found({ depth: "4" }, 2)).notes).toEqual(["모델 AAS 학습 설정 글 가운데 2조각은 「이름=값」 으로 읽지 못해 쓰지 않았습니다."])
  })
})

describe("칸 출처 한 줄", () => {
  const p = prefillParams(CAT, found({ depth: "4" }))
  it("처음 값 그대로면 AAS 에서 또는 엔진 기본값, 고치면 「직접 입력」 과 처음 값 — 화면 글에 AAS 경로(영어)는 없다", () => {
    expect(p.origins.depth).toEqual({ source: "aas", aasText: "4", from: FROM })
    expect(paramSourceText(field("depth"), p.origins.depth, "4")).toBe("출처: AAS 에서 (모델 학습 설정)")
    expect(paramSourceText(field("depth"), p.origins.depth, "4.0")).toBe("출처: AAS 에서 (모델 학습 설정)")
    expect(paramSourceText(field("depth"), p.origins.depth, "8")).toBe("출처: 직접 입력 · AAS 값은 4")
    expect(paramSourceText(field("iterations"), p.origins.iterations, "500")).toBe("출처: 엔진 기본값 500")
    expect(paramSourceText(field("iterations"), p.origins.iterations, "900")).toBe("출처: 직접 입력 · 엔진 기본값은 500")
  })
})

describe("범위 밖 AAS 값", () => {
  it("엔진 기본값으로 돌리지 않고 칸 오류를 낸다 — 고치면 사라진다", () => {
    const p = prefillParams(CAT, found({ depth: "40" }))
    expect(p.texts.depth).toBe("40")
    expect(prefillError(field("depth"), p.origins.depth, "40", "catboost")).toBe("트리 깊이 (depth): 1 이상 16 이하 이어야 합니다. (모델 AAS 학습 설정 값 40)")
    expect(prefillError(field("depth"), p.origins.depth, "8", "catboost")).toBeNull()
    expect(prefillError(field("iterations"), p.origins.iterations, "0", "catboost")).toBeNull()
  })
})
