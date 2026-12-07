import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { LineageLine } from "@/components/registry/lineage-line"
import type { CatalogLineage } from "@/lib/registry/catalog-types"

const line: CatalogLineage = { ai_model_version_id: 76, train_run_id: 60, base: { ai_model_version_id: 75, model_name: "원본" }, ai_ready_dataset_id: 9, dataset_name: "학습 자료", trained_by: 43 }
const text = (over: Partial<CatalogLineage> = {}, viewerId: number | null = 43) => {
  const html = renderToStaticMarkup(createElement(LineageLine, { lineage: { ...line, ...over }, viewerId }))
  return { html, words: html.replace(/<[^>]*>/g, "").replace(/<!-- -->/g, "") }
}

test("계보 한 줄: 원래 모델 · 데이터셋 · 학습 작업 링크. 이름이 없으면 번호로, 원래 모델이 없으면 그렇게 적는다", () => {
  const full = text()
  expect(full.words).toBe("학습에서 나온 모델 —원래 모델 원본(버전 75)· 학습 데이터셋 학습 자료· 학습 작업 60 다시 보기")
  expect(full.html).toContain('href="/models/reg-75"')
  expect(full.html).toContain('href="/training/runs/60"')
  expect(text({ dataset_name: null }).words).toContain("학습 데이터셋 번호 9")
  expect(text({ base: { ai_model_version_id: 75, model_name: null } }).html).not.toContain("/models/")
  expect(text({ base: null }).words).toContain("원래 모델 없이 처음부터 학습")
})

test("남이 넣은 학습 · 요청 사용자를 모르면 링크 대신 「학습한 사람만 열 수 있음」", () => {
  for (const closed of [text({}, 7), text({}, null), text({ trained_by: null })]) {
    expect(closed.html).not.toContain("/training/runs/")
    expect(closed.words).toContain("학습 작업 60 (학습한 사람만 열 수 있음)")
  }
})
