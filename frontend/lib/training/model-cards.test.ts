import { describe, expect, it } from "vitest"

import { modelItem } from "@/lib/registry/catalog-fixtures"

import {
  ALL,
  buildModelCards,
  filterCards,
  firstSentence,
  frameworkOptions,
  REASON_NO_PAIR,
  REASON_NO_ROW,
} from "./model-cards"

const pair = (id: number) => ({ aas_composition_id: id, aas_identifier: null, aas_version_label: "1.0" })
const row = (composition: number, versionId: number) => ({ composition, versionId, name: "m", versionLabel: "1.0" })

describe("buildModelCards", () => {
  it("짝이 있고 등록 행이 있으면 판 번호를 붙이고 고를 수 있다", () => {
    const [c] = buildModelCards([modelItem({ pair: pair(49) })], [row(49, 61), row(50, 70)])
    expect(c.composition).toBe(49)
    expect(c.versionId).toBe(61)
    expect(c.blockReason).toBeNull()
    expect(c.model.name).toBe("AI4I CatBoost") // 줄 번호(reg-55)는 대표 판이고, 학습에 쓰는 판은 versionId
  })

  it("등록 행에 그 짝이 없으면 짝 번호는 두고 고를 수 없다(행 목록이 null 이어도 같다)", () => {
    const [a] = buildModelCards([modelItem({ pair: pair(49) })], [row(50, 70)])
    expect([a.composition, a.versionId, a.blockReason]).toEqual([49, null, REASON_NO_ROW])
    const [b] = buildModelCards([modelItem({ pair: pair(49) })], null)
    expect([b.composition, b.versionId, b.blockReason]).toEqual([49, null, REASON_NO_ROW])
  })

  it("짝이 없으면 고를 수 없다", () => {
    const [c] = buildModelCards([modelItem({ pair: null })], [row(49, 61)])
    expect([c.composition, c.versionId, c.blockReason]).toEqual([null, null, REASON_NO_PAIR])
  })

  it("기존 학습 데이터셋 이름과 링크를 옮기고, 없으면 둘 다 null", () => {
    const [a] = buildModelCards([modelItem({ dataset: { ai_dataset_id: 4, name: "AI4I 2020" } })], [])
    expect([a.datasetName, a.datasetHref]).toEqual(["AI4I 2020", "/datasets/regd-4"])
    const [b] = buildModelCards([modelItem({ dataset: null })], [])
    expect([b.datasetName, b.datasetHref]).toEqual([null, null])
  })

  it("카드 순서는 카탈로그 순서 그대로다", () => {
    const list = [modelItem({ name: "다", ai_model_id: 3 }), modelItem({ name: "가", ai_model_id: 1 }), modelItem({ name: "나", ai_model_id: 2 })]
    expect(buildModelCards(list, []).map((c) => c.model.name)).toEqual(["다", "가", "나"])
  })
})

describe("값 없는 칸은 빠진다", () => {
  it("설명이 비면 첫 문장이 null 이고, 있으면 첫 문장만", () => {
    expect(firstSentence("")).toBeNull()
    expect(firstSentence("   ")).toBeNull()
    expect(firstSentence("첫째 문장입니다. 둘째 문장입니다.")).toBe("첫째 문장입니다.")
    expect(firstSentence("마침표 없는 설명")).toBe("마침표 없는 설명")
  })

  it("프레임워크 거르개에는 값 없는 줄(「—」)이 들어가지 않는다", () => {
    const cards = buildModelCards([modelItem({ framework: "CatBoost" }), modelItem({ framework: null }), modelItem({ framework: "CatBoost" })], [])
    expect(frameworkOptions(cards)).toEqual(["CatBoost"])
  })
})

describe("filterCards", () => {
  const cards = buildModelCards(
    [
      modelItem({ name: "고장 예측", task_type: "Classification", framework: "CatBoost", tags: ["설비"] }),
      modelItem({ name: "전력 예측", task_type: "Regression", framework: "XGBoost", tags: ["전력"] }),
    ],
    [],
  )
  it("찾기는 이름 · 태그에서, 문제 종류 · 프레임워크는 값이 같은 것만", () => {
    expect(filterCards(cards, "전력", ALL, ALL).map((c) => c.model.name)).toEqual(["전력 예측"])
    expect(filterCards(cards, "", "Classification", ALL).map((c) => c.model.name)).toEqual(["고장 예측"])
    expect(filterCards(cards, "", ALL, "XGBoost").map((c) => c.model.name)).toEqual(["전력 예측"])
    expect(filterCards(cards, "catboost", "Regression", ALL)).toEqual([])
  })
})
