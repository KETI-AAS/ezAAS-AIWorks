import { expect, test } from "vitest"

import { modelItem } from "./catalog-fixtures"
import { versionFilesAt } from "./catalog-adapter"
import { parseModelDetail, parseVersionFiles } from "./catalog-parse"
import { datasetFormatWord, fileDownloadHref } from "./file-words"

const version = (over: Record<string, unknown> = {}) => ({
  ai_model_version_id: 55, version: "1.0", created_at: null, metrics: {}, framework: null, algorithm: null, ...over,
})
const detail = (versions: unknown[]) => parseModelDetail({ ...modelItem(), environment: null, overrides: {}, versions, pairs: [] })

test("판의 files: 없으면(옛 응답) 둘 다 null · 있으면 그대로 · 꼴이 틀린 쪽만 null · 모르는 꼴 낱말은 other", () => {
  expect(parseVersionFiles(undefined)).toEqual({ model: null, dataset: null })
  const full = {
    model: { name: "모델.zip", size_bytes: 1200, sha256: "ab".repeat(32) },
    dataset: { name: "진동.csv", size_bytes: 40, sha256: "cd".repeat(32), format: "csv" },
  }
  expect(parseVersionFiles(full)).toEqual(full)
  expect(parseVersionFiles({ ...full, dataset: null })).toEqual({ model: full.model, dataset: null })
  expect(parseVersionFiles({ model: { name: "m.zip", size_bytes: "큼", sha256: "x" }, dataset: { ...full.dataset, format: 7 } })).toEqual({
    model: null,
    dataset: { ...full.dataset, format: "other" },
  })

  const d = detail([version({ files: full }), version({ ai_model_version_id: 57 })])
  expect(d?.versions.map((v) => v.files)).toEqual([full, { model: null, dataset: null }])
  expect(versionFilesAt(d!, 55)).toEqual(full)
  expect(versionFilesAt(d!, 57)).toEqual({ model: null, dataset: null })
  expect(versionFilesAt(d!, 99)).toEqual({ model: null, dataset: null })
})

test("꼴 낱말 표와 내려받기 주소: 서비스 꼴 일곱이 한글 · 파일 꼴 이름이고, 모르는 낱말은 그 밖의 꼴", () => {
  expect(["csv", "tsv", "parquet", "json", "xlsx", "zip", "other", "pdf"].map(datasetFormatWord)).toEqual([
    "CSV", "TSV", "Parquet", "JSON", "엑셀(xlsx)", "ZIP", "그 밖의 꼴", "그 밖의 꼴",
  ])
  expect(fileDownloadHref(57, "model")).toBe("/api/model-registrations/57/files/model")
  expect(fileDownloadHref(57, "dataset")).toBe("/api/model-registrations/57/files/dataset")
})
