// registry 0297 — 데이터셋 줄의 출처 한 줄 · 상세 출처 칸. v1 에는 화면 시험 틀(jsdom)이 없어 서버 그리기(renderToStaticMarkup)로 본다.
// 「없어야 할 낱말」 을 보기 전에 있어야 할 한글 글이 실제로 그려졌음을 먼저 단언한다(오류 패턴 2).
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { DatasetOrigin } from "@/lib/registry-data"
import { DatasetOriginInfo, DatasetOriginTag } from "./dataset-origin-tag"

const TRAINED: DatasetOrigin = {
  kind: "trained",
  runs: [{ runId: 3, modelEntryId: "reg-13", modelName: "지어낸 학습 모델" }],
  sourceDatasetId: "regd-4",
}
const text = (html: string) => html.replace(/<[^>]+>/g, "")

describe("데이터셋 출처 한 줄", () => {
  it("학습 데이터는 배지 글 · 학습 번호 · 모델 이름을 한 줄로 그리고 줄어들지 않는 배지 글을 둔다", () => {
    const html = renderToStaticMarkup(createElement(DatasetOriginTag, { origin: TRAINED }))
    expect(text(html)).toContain("학습 데이터 (Trained)· 학습 3 · 지어낸 학습 모델")
    expect(html).toContain('data-origin="trained"')
    expect(html).toContain('title="학습 데이터 (Trained) · 학습 3 · 지어낸 학습 모델"')
    expect(html).toMatch(/class="shrink-0">학습 데이터 \(Trained\)/) // 긴 모델 이름이 배지 글을 밀지 않게(오류 패턴 3)
    expect(text(html)).not.toMatch(/\btrained\b/)
  })
  it("올린 데이터는 작고 옅은 글 하나, 출처가 없으면(예시 데이터 · 옛 서비스) 아무것도 그리지 않는다", () => {
    const html = renderToStaticMarkup(createElement(DatasetOriginTag, { origin: { kind: "uploaded" } }))
    expect(text(html)).toBe("올린 데이터 (Uploaded)")
    expect(html).toContain("text-muted-foreground")
    expect(text(html)).not.toMatch(/\buploaded\b/)
    expect(renderToStaticMarkup(createElement(DatasetOriginTag, {}))).toBe("")
  })
  it("상세 출처 칸은 설명 · 학습 모델 바로가기 · 원본 데이터셋 바로가기를 그린다", () => {
    const html = renderToStaticMarkup(createElement(DatasetOriginInfo, { origin: TRAINED }))
    expect(text(html)).toContain("학습 3 결과를 등록하며 생긴 데이터입니다.")
    expect(html).toContain('href="/models/reg-13"')
    expect(text(html)).toContain("학습 3 모델 · 지어낸 학습 모델")
    expect(html).toContain('href="/datasets/regd-4"')
    expect(text(html)).toContain("원본 데이터셋 보기")
  })
})
