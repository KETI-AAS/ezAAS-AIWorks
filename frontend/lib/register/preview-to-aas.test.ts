import { describe, expect, it } from "vitest"

import { extractDatasetMeta, extractModelMeta } from "@/lib/aas/extract-metadata"
import type { AasxUploaded } from "@/lib/register/client"
import { previewToAnalysis } from "@/lib/register/preview-to-aas"

const preview = (over: Partial<AasxUploaded> = {}, dataset: Partial<AasxUploaded["dataset"]> = {}): AasxUploaded => ({
  aasx_sha256: "a".repeat(64),
  size_bytes: 1234,
  file_name: "ai4i.aasx",
  shell_id: "urn:example:aas:ai4i",
  version_label: "v2",
  aas_version: "1.0",
  product_uri: "urn:example:product:1",
  skipped: [],
  dataset: { name: "ai4i2020", version: "3", problem: "classification", product_aas_identifier: null, notes: [], ...dataset },
  ...over,
})

describe("미리 보기 → 옛 추출 칸", () => {
  it("데이터셋 · 모델 두 구조로 가르고 각 칸에 미리 보기 값만 옮긴다", () => {
    const a = previewToAnalysis(preview())
    const kinds = Object.fromEntries(a.submodels.map((s) => [s.autoKind, s.submodel]))
    expect(Object.keys(kinds).sort()).toEqual(["dataset", "model"])
    expect(a.datasetKey).toBeDefined()
    expect(a.modelKey).toBeDefined()
    expect(extractDatasetMeta(kinds.dataset)).toMatchObject({ version: "3", task: "classification" })
    expect(extractModelMeta(kinds.model).version).toBe("v2")
  })

  it("미리 보기에 없는 값은 지어내지 않는다: 문제 종류 · 파일 형식 · Framework · 작성자 · 개요 · 키워드는 비어 있다", () => {
    const a = previewToAnalysis(preview({}, { problem: null }))
    const ds = extractDatasetMeta(a.submodels.find((s) => s.autoKind === "dataset")!.submodel)
    const md = extractModelMeta(a.submodels.find((s) => s.autoKind === "model")!.submodel)
    expect(ds.task).toBeUndefined()
    for (const k of ["fileType", "dataType", "author", "summary", "keywords", "license"] as const) expect(ds[k], `데이터셋 ${k}`).toBeUndefined()
    for (const k of ["framework", "author", "summary", "keywords", "license", "task"] as const) expect(md[k], `모델 ${k}`).toBeUndefined()
  })

  it("모델 판 이름이 없으면 「—」 이다(화면이 v1.0 을 대신 보이지 않게)", () => {
    const a = previewToAnalysis(preview({ version_label: null }))
    expect(extractModelMeta(a.submodels.find((s) => s.autoKind === "model")!.submodel).version).toBe("—")
  })
})
