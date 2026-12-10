// 0304: 공개 범위를 목록 · 짝 카드에서도 저장된 값으로 — 기록이 없으면 「기록 없음」(비공개 · 공개로 짐작하지 않는다). 시험 자료는 지어낸 것.
import { describe, expect, it } from "vitest"

import { visibilityDiffersNote } from "@/lib/register/visibility-word"
import { pairAccessOf, toAssetPairs, toDataset, toModel } from "./catalog-adapter"
import { parseDataset, parseDatasetDetail, parseModel, parsePairLine } from "./catalog-parse"

const rawModel = (extra: Record<string, unknown> = {}) => ({ ai_model_id: 2, first_version_id: 5, version_count: 1, name: "지어낸 모델", ...extra })
const rawDataset = (extra: Record<string, unknown> = {}) => ({ ai_dataset_id: 7, name: "지어낸 데이터셋", version_count: 1, pair_count: 1, ...extra })
const rawPair = { aas_composition_id: 3, ai_model_id: 2, model_name: "지어낸 모델", ai_dataset_id: 7, dataset_name: "지어낸 데이터셋" }

describe("목록 줄의 공개 범위", () => {
  it("모델 · 데이터셋 목록 줄이 저장 값을 싣는다(상세만이 아니다)", () => {
    expect(toModel(parseModel(rawModel({ visibility: "private" }))!).visibility).toBe("private")
    expect(toDataset(parseDataset(rawDataset({ visibility: "public" }))!).visibility).toBe("public")
  })
  it("옛 응답(칸 없음) · 낱말 밖이면 null — 등록 줄이라 칸은 있고 값이 기록 없음", () => {
    for (const extra of [{}, { visibility: "internal" }, { visibility: null }]) {
      const m = toModel(parseModel(rawModel(extra))!)
      expect("visibility" in m && m.visibility === null).toBe(true)
      const d = toDataset(parseDataset(rawDataset(extra))!)
      expect("visibility" in d && d.visibility === null).toBe(true)
    }
  })
})

describe("짝 카드의 접근 표시 = 그 짝 모델 값", () => {
  it("public · private · 기록 없음 → Public · Private · Unknown(비공개로 박지 않는다)", () => {
    expect([pairAccessOf("public"), pairAccessOf("private"), pairAccessOf(null), pairAccessOf(undefined)]).toEqual(["Public", "Private", "Unknown", "Unknown"])
    const pairs = (vis: unknown) =>
      toAssetPairs([parsePairLine(rawPair)!], [parseModel(rawModel({ visibility: vis }))!], [parseDataset(rawDataset({ visibility: "private" }))!])
    expect(pairs("public")[0].access).toBe("Public")  // 데이터셋 값이 아니라 모델 값
    expect(pairs(undefined)[0].access).toBe("Unknown")
  })
})

describe("데이터셋 상세 — 등록마다 값이 다를 때", () => {
  it("visibility_differs 가 참이면 상세에 칸이 생기고, 아니면 칸이 없다", () => {
    expect(toDataset(parseDatasetDetail(rawDataset({ versions: [], pairs: [], visibility: "private", visibility_differs: true }))!).visibilityDiffers).toBe(true)
    for (const extra of [{}, { visibility_differs: false }, { visibility_differs: "yes" }]) {
      expect("visibilityDiffers" in toDataset(parseDatasetDetail(rawDataset({ versions: [], pairs: [], ...extra }))!)).toBe(false)
    }
  })
  it("안내 글은 받기가 따르는 값을 화면 낱말로 댄다", () => {
    expect(visibilityDiffersNote("private")).toBe("등록마다 공개 범위가 다릅니다 — 받기는 「비공개」 값을 따릅니다")
    expect(visibilityDiffersNote(null)).toBe("등록마다 공개 범위가 다릅니다 — 받기는 「기록 없음」 값을 따릅니다")
  })
})
