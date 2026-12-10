// 0304: 공개 범위 필터는 공개 · 비공개 · 기록 없음 셋으로 센다 — 등록 줄은 저장 값, 기록이 없으면 「기록 없음」 에만.
import { describe, expect, it } from "vitest"

import { datasetFacetValues, datasetFilterGroups, modelFacetValues, modelFilterGroups } from "./registry-facets"
import { datasets, models } from "./registry-data"

const accessOptions = (groups: readonly { id: string; options: readonly string[] }[]) => groups.find((g) => g.id === "access")?.options

describe("공개 범위 필터", () => {
  it("모델 · 데이터셋 모두 선택지가 셋이다", () => {
    expect(accessOptions(modelFilterGroups)).toEqual(["공개", "비공개", "기록 없음"])
    expect(accessOptions(datasetFilterGroups)).toEqual(["공개", "비공개", "기록 없음"])
  })
  it("등록 줄은 저장 값으로 센다 — 기록 없음은 공개 · 비공개 어느 쪽에도 들지 않는다", () => {
    const m = models[0]
    expect(modelFacetValues({ ...m, visibility: "private" }).access).toEqual(["비공개"])
    expect(modelFacetValues({ ...m, visibility: "public" }).access).toEqual(["공개"])
    expect(modelFacetValues({ ...m, visibility: null }).access).toEqual(["기록 없음"])
    const d = datasets[0]
    expect(datasetFacetValues({ ...d, visibility: "private" }).access).toEqual(["비공개"])
    expect(datasetFacetValues({ ...d, visibility: null }).access).toEqual(["기록 없음"])
  })
  it("예시 줄(칸 없음)은 지금처럼 라이선스로 가르고 「기록 없음」 이 나오지 않는다", () => {
    for (const m of models) expect("visibility" in m).toBe(false)
    expect(new Set(models.flatMap((m) => modelFacetValues(m).access))).not.toContain("기록 없음")
    expect(new Set(datasets.flatMap((d) => datasetFacetValues(d).access))).not.toContain("기록 없음")
  })
})
