// 학습으로 생긴 뒤 판(0171): 글 · 풀이 · 이름 표 · 목록의 뒤 판 번호. 못 보는 것: 화면 그림(client 부품은 node 시험에서 안 그려진다) — 줄 연결은 소스 글로 본다.
import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

import { laterResultHref, laterResultText, laterVersionLine, laterVersionLineFor, registeredVersionOfLater, versionNames } from "./later-version"
import { registeredVersionsFromBody, registrationOf } from "./registered-versions"
import { parseRow, type RegistrationRow } from "./registrations"

const body = (over: Record<string, unknown> = {}) => ({
  ai_model_version_id: 47,
  ai_model_id: 9,
  name: "공정 모델",
  task_type: "regression",
  created_at: "2026-11-09T00:00:00Z",
  aas_composition_id: 3,
  aas_identifier: "urn:x",
  aas_version_label: "1",
  dataset: { ai_dataset_id: 7, name: "d", product_aas_identifier: null, undecided: false, current_aid_version_id: 2, current_version: "v1" },
  ...over,
})
const rowOf = (over: Record<string, unknown> = {}) => parseRow(body(over)) as RegistrationRow

test("글 한 줄 · 등록 결과 글 · 주소", () => {
  expect(laterVersionLine(47)).toBe("학습으로 생긴 버전 · 등록은 버전 47")
  expect(laterResultText(47)).toBe("이 버전은 학습으로 생겼습니다 — 등록 결과는 버전 47")
  expect(laterResultHref(47)).toBe("/register/result/47")
})

test("한 건 읽기 행: 뒤 판이면 등록한 판 번호, 첫 판 · 옛 응답이면 null", () => {
  expect(registeredVersionOfLater(rowOf({ ai_model_version_id: 57, registered_version_id: 47, later_version: true }))).toBe(47)
  expect(registeredVersionOfLater(rowOf({ registered_version_id: 47, later_version: false }))).toBeNull()
  expect(registeredVersionOfLater(rowOf())).toBeNull()
  // 이상한 값은 없음으로 읽는다(행을 거절하지 않는다)
  const odd = rowOf({ ai_model_version_id: 57, registered_version_id: "x", later_version: "yes", later_versions: [1, "a", 0, 2.5, 3] })
  expect(registeredVersionOfLater(odd)).toBeNull()
  expect(odd.later_versions).toEqual([1, 3])
})

test("모델 상세: 고른 판이 등록한 판이 아닐 때만 한 줄", () => {
  expect(laterVersionLineFor(47, 57)).toBe("학습으로 생긴 버전 · 등록은 버전 47")
  expect(laterVersionLineFor(47, 47)).toBeNull()
  expect(laterVersionLineFor(47, undefined)).toBeNull()
})

test("판 번호 → 모델 이름: 첫 판 행이 알린 뒤 판도 같은 이름", () => {
  const rows = [rowOf({ later_versions: [57, 60] }), rowOf({ ai_model_version_id: 80, name: "다른 모델" })]
  expect(versionNames(rows)).toEqual({ 47: "공정 모델", 57: "공정 모델", 60: "공정 모델", 80: "다른 모델" })
})

test("목록: 뒤 판 번호도 「등록 있음」 이고 행은 늘지 않는다 · 모르는 번호는 그대로 없음", () => {
  const reg = registeredVersionsFromBody({ items: [{ ai_model_version_id: 47, later_versions: [57, 61, "x", 0] }, { ai_model_version_id: 80 }] }, 200)
  expect(reg).toEqual({ kind: "known", has: new Set([47, 57, 61, 80]), complete: true })
  expect(registrationOf(reg, 57)).toBe("yes")
  expect(registrationOf(reg, 58)).toBe("no")
  // later_versions 가 없는 옛 응답은 전과 같다
  expect(registeredVersionsFromBody({ items: [{ ai_model_version_id: 47 }] }, 200)).toEqual({ kind: "known", has: new Set([47]), complete: true })
})

test("줄 연결: 등록 결과 길 · 작업대 · 상세 · 관리 화면이 이 모듈의 글 · 풀이를 쓴다", () => {
  const read = (p: string) => readFileSync(p, "utf8")
  const result = read("app/register/result/[versionId]/page.tsx")
  expect(result).toContain("registeredVersionOfLater(r.item)")
  expect(result).toContain("<LaterVersionResult")
  const part = read("components/register/later-version-result.tsx")
  expect(part).toContain("laterResultText(registeredVersionId)")
  expect(part).toContain("href={laterResultHref(registeredVersionId)}")
  expect(read("app/models/[id]/deploy/page.tsx")).toContain("laterVersionLine(target.registeredVersionId)")
  expect(read("app/models/[id]/deploy/page.tsx")).toContain("loadReferenceRows(target.registeredVersionId ?? target.binding.versionId")
  expect(read("components/model/model-detail.tsx")).toContain("laterVersionLineFor(registered.versionId, selectedVersion?.versionId)")
  expect(read("app/admin/page.tsx")).toContain("versionNames(r.items)")
})
