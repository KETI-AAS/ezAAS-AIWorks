import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { DatasetDetail } from "@/components/dataset/dataset-detail"
import { toDataset } from "@/lib/registry/catalog-adapter"
import { parseDatasetDetail } from "@/lib/registry/catalog-parse"
import { datasetItem, pairLine } from "@/lib/registry/catalog-fixtures"

// 데이터셋 상세의 「등록 때 적은 값」 줄(0201). 서버에서 한 번 그린 글만 본다 — 탭을 누르는 동작은 끝 시험이 본다.
const body = (over: Record<string, unknown>) => ({
  ...datasetItem({ description: "설비 진동을 모은 표", tags: ["제조", "진동"], source: null }),
  versions: [{ aid_version_id: 3, version: "1.0", created_at: null, records: 10000, columns: 7 }],
  pairs: [pairLine()], environment: null, environment_omitted: "missing", ...over,
})
const render = (over: Record<string, unknown>) => {
  const d = parseDatasetDetail(body(over))!
  return { d, html: renderToStaticMarkup(createElement(DatasetDetail, { dataset: toDataset(d), visibility: d.visibility, linkedModels: [], aas: null, record: d })) }
}

describe("데이터셋 상세: 공개 범위", () => {
  it("응답의 공개 범위 낱말을 그대로 싣고, 모르는 낱말 · 없음은 null", () => {
    expect(parseDatasetDetail(body({ visibility: "private" }))?.visibility).toBe("private")
    expect(parseDatasetDetail(body({ visibility: "public" }))?.visibility).toBe("public")
    expect(parseDatasetDetail(body({ visibility: "secret" }))?.visibility).toBeNull()
    expect(parseDatasetDetail(body({}))?.visibility).toBeNull()
  })

  it("공개 범위가 있으면 개요 · 키워드 · 공개 범위 「내려받기에만 적용됩니다」 · 출처가 한 카드로 보인다", () => {
    const { html } = render({ visibility: "private" })
    expect(html).toContain('data-testid="registered-card"')
    expect(html).toContain("개요: 설비 진동을 모은 표")
    expect(html).toContain("키워드: 제조 · 진동")
    expect(html).toContain("공개 범위: 비공개 — 내려받기에만 적용됩니다")
    expect(html).toContain("등록 때 적음")
    expect(html).toContain("라이선스") // 라이선스 줄은 그대로
  })

  it("공개 범위가 없으면(옛 등록) 카드 없이 지금처럼 설명 한 줄", () => {
    const { html } = render({})
    expect(html).not.toContain("registered-card")
    expect(html).toContain("설비 진동을 모은 표")
  })
})
