// 상세의 「관리자 확인」 줄은 고른 판을, 「어긋남」 자리는 등록한 판을 본다. 못 보는 것: 화면 그림(client 부품은 node 시험에서 안 그려진다).
import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

import { detailPanelVersions } from "./detail-versions"

test("판 둘 · 둘째(22)를 고르면: 확인 줄은 22, 어긋남 자리는 등록한 판(2)과 안내 한 줄", () => {
  const p = detailPanelVersions(2, 22)
  expect(p.reviewVersionId).toBe(22)
  expect(p.conflictVersionId).toBe(2)
  expect(p.conflictNote).toBe("등록한 버전(버전 2)의 AAS 값 기준입니다. 고친 값은 등록한 버전에 저장됩니다.")
})

test("판 둘 · 첫째(2)를 고르면: 둘 다 2, 안내 없음", () => {
  expect(detailPanelVersions(2, 2)).toEqual({ reviewVersionId: 2, conflictVersionId: 2, conflictNote: null })
})

test("판 하나 · 고른 판이 없어도(undefined) 등록한 판으로 같다", () => {
  expect(detailPanelVersions(5)).toEqual({ reviewVersionId: 5, conflictVersionId: 5, conflictNote: null })
  expect(detailPanelVersions(5, 5).conflictNote).toBeNull()
})

test("model-detail 이 이 함수의 결과로 두 부품에 판 번호를 준다(줄 연결 확인)", () => {
  const src = readFileSync("components/model/model-detail.tsx", "utf8")
  expect(src).toContain("detailPanelVersions(registered.versionId, selectedVersion?.versionId)")
  expect(src).toMatch(/<ReviewStatusLine versionId=\{panels\.reviewVersionId\}/)
  expect(src).toMatch(/<EngineConflictPanel[^>]*versionId=\{panels\.conflictVersionId\}[^>]*savedOverrides=\{registered\.overrides\}[^>]*versionNote=\{panels\.conflictNote\}/)
})
