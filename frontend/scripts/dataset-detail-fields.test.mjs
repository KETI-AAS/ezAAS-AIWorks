// 데이터셋 상세의 주석 파일 · 데이터 카테고리: 응답 → parseDatasetDetail → toDataset → 화면 글. 지어낸 값.
// 의존 없음:  node --test scripts/dataset-detail-fields.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { datasetDetail, datasetRow, load } from "./real-support.mjs"

const { parseDataset, parseDatasetDetail } = await load("lib/registry/catalog-parse.ts")
const { toDataset } = await load("lib/registry/catalog-adapter.ts")
const { annotationFileText } = await load("lib/registry/annotation-file-text.ts")

const shown = (over) => toDataset(parseDatasetDetail(datasetDetail(over)))
const file = (over = {}) => ({ name: "col_a.xlsx", format: "xlsx", size_bytes: 900, issue: null, download_version_id: 5, ...over })

test("주석 파일: 자리 없음 · 자리만 있음 · 파일 있음을 가른다", () => {
  assert.equal(annotationFileText(shown({ annotation_file: null }).annotation), "없음")
  const empty = shown({ annotation_file: file({ name: null, format: null, size_bytes: null, issue: "annotation_file_missing", download_version_id: null }) })
  assert.equal(annotationFileText(empty.annotation), "자리는 있지만 파일이 담기지 않음")
  assert.deepEqual([empty.storage.annotationFile, empty.storage.annotationFormat], ["—", "—"])
  const stored = shown({ annotation_file: file() })
  assert.equal(annotationFileText(stored.annotation), "col_a.xlsx · XLSX")
  assert.deepEqual([stored.storage.annotationFile, stored.storage.annotationFormat], ["col_a.xlsx", "XLSX"])
  assert.equal(annotationFileText(shown({ annotation_file: file({ format: null }) }).annotation), "col_a.xlsx")
})

test("주석 파일: 칸이 없는 목록 줄은 「없음」이라 하지 않고 「—」", () => {
  const listed = toDataset(parseDataset(datasetRow()))
  assert.equal("annotation" in listed, false)
  assert.equal(annotationFileText(listed.annotation), "—")
})

test("데이터 카테고리: 등록 때 낱말 그대로, 없으면 싣지 않는다", () => {
  assert.equal(shown({ data_category: "공정 데이터" }).dataCategory, "공정 데이터")
  assert.equal(shown({ data_category: null }).dataCategory, undefined)
  assert.equal(shown({}).dataCategory, undefined)
})
