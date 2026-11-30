import { expect, test } from "vitest"

import { checkEnvironment, checkList, type HubItem, type HubSync } from "@/lib/register/hub-client"
import { filterLine, HUB_REGISTER_REASON, isProductUriMissing, itemMeta, PRODUCT_URI_MISSING_TEXT, shortTime, showDeletedToggle, syncLine } from "@/lib/register/hub-view"

const sync = (o: Partial<HubSync>): HubSync => ({
  as_of: "2026-11-13T05:40:17Z",
  stalled: false,
  consecutive_failures: 0,
  last_attempt_at: null,
  last_error: null,
  newest_hub_updated_at: null,
  ...o,
})

const item: HubItem = {
  instance_key: 1, name: "n", aas_identifier: null, aas_id_short: null, asset_id: null, platform: "ezAAS Hub",
  updated_at: null, contains: [], submodel_count: 0, status: null, deleted: false,
}

test("동기화 줄: 멈춘 때는 기준 시각과 연속 실패 수를 함께 말한다", () => {
  const ok = syncLine(sync({}))
  expect(ok.stalled).toBe(false)
  expect(ok.text).toContain("AAS 허브 목록 기준 시각")
  expect(ok.text).not.toContain("멈춤")
  const bad = syncLine(sync({ stalled: true, consecutive_failures: 1464 }))
  expect(bad.stalled).toBe(true)
  expect(bad.text).toContain("목록이 멈춰 있습니다")
  expect(bad.text).toContain("1464번")
})

test("동기화 줄: 상태 표에 행이 없으면 멈춤이라 단정하지 않고 모른다고 말한다", () => {
  const r = syncLine(sync({ as_of: null, stalled: null, consecutive_failures: null }))
  expect(r.stalled).toBe(false)
  expect(r.text).toContain("알 수 없습니다")
  expect(r.text).toContain("—")
})

test("시각: 읽을 수 없는 글은 원문 그대로 · 비면 줄표", () => {
  expect(shortTime(null)).toBe("—")
  expect(shortTime("어제")).toBe("어제")
  expect(shortTime("2026-11-13T05:40:17Z")).toMatch(/^2026-11-1[23] \d\d:\d\d$/)
})

test("부제: 서브모델 종류가 없으면 없다고 말한다", () => {
  expect(itemMeta(item)).toBe("ezAAS Hub · 정보 종류 없음 · —")
  expect(itemMeta({ ...item, contains: ["AID", "AIMN"] })).toContain("데이터셋 · 모델")
})

test("막힘 글(503 hub_not_configured): 환경 변수 이름을 보이지 않고 관리자에게 알리라고 하며 파일 올리기를 권하지 않는다", () => {
  expect(HUB_REGISTER_REASON).not.toContain("AAS_HUB_AASX_SOURCE=hub")
  expect(HUB_REGISTER_REASON).not.toContain("mirror")
  expect(HUB_REGISTER_REASON).toContain("관리자에게 알려 주세요")
  expect(HUB_REGISTER_REASON).not.toContain("파일 업로드")
  expect(HUB_REGISTER_REASON).not.toContain("연결 전")
})

test("응답 꼴 확인: 목록 · 구조가 틀리면 까닭을 주고 맞으면 null", () => {
  expect(checkList({ items: [item], total: 1, total_not_deleted: 335, sync: sync({}) })).toBeNull()
  expect(checkList({ items: [item], total: 1, sync: sync({}) })).toBe("목록") // 거르기 전 수가 없으면 틀린 꼴
  expect(checkList({ items: [{ instance_key: "1" }], total: 1, total_not_deleted: 1, sync: {} })).toBe("목록 줄")
  expect(checkList({ items: [], total: 0 })).toBe("목록")
  const env = { assetAdministrationShells: [], submodels: [], conceptDescriptions: [] }
  expect(checkEnvironment({ instance_key: 1, environment: env })).toBeNull()
  expect(checkEnvironment({ instance_key: 1, environment: null, environment_omitted: "too_large" })).toBeNull()
  expect(checkEnvironment({ instance_key: 1, environment: null })).toBe("구조 없음의 까닭")
  expect(checkEnvironment({ instance_key: 1, environment: { submodels: [] } })).toBe("구조")
})

test("목록 위 한 줄: 숫자는 응답에서 — 기본 · 찾는 중 · 검수(조건 풀림)", () => {
  const l = { total: 212, total_not_deleted: 335 }
  expect(filterLine(l, { withDeleted: false, searching: false })).toBe("검증 성공 · 데이터셋과 모델 정보가 있는 것 212 건 / 전체 335")
  expect(filterLine({ total: 3, total_not_deleted: 335 }, { withDeleted: false, searching: true })).toBe(
    "검증 성공 · 데이터셋과 모델 정보가 있는 것 중 찾은 3 건 / 전체 335",
  )
  const open = filterLine({ total: 340, total_not_deleted: 335 }, { withDeleted: true, searching: false })
  expect(open).toContain("조건을 풀어")
  expect(open).toContain("340")
  expect(open).toContain("335")
  expect(open).not.toContain("검증 성공")
})

test("제품 주소 없음 표시: 서비스가 true 로 준 줄만 · 칸이 없는 옛 응답은 표시하지 않고 글은 정해진 말", () => {
  expect(isProductUriMissing({ ...item, product_uri_missing: true })).toBe(true)
  expect(isProductUriMissing({ ...item, product_uri_missing: false })).toBe(false)
  expect(isProductUriMissing(item)).toBe(false)
  expect(PRODUCT_URI_MISSING_TEXT).toBe("등록 불가 — 제품 주소 없음")
  expect(checkList({ items: [{ ...item, product_uri_missing: true }], total: 1, total_not_deleted: 1, sync: sync({}) })).toBeNull()
})

test("지워진 것도 보기 체크: 주소에 all=1 이 있을 때만 · 기본 주소 · 다른 값 · 비슷한 이름은 그리지 않는다", () => {
  expect(showDeletedToggle("?all=1")).toBe(true)
  expect(showDeletedToggle("?step=1&all=1")).toBe(true)
  expect(showDeletedToggle("")).toBe(false)
  expect(showDeletedToggle("?step=1")).toBe(false)
  expect(showDeletedToggle("?all=0")).toBe(false)
  expect(showDeletedToggle("?all=true")).toBe(false)
  expect(showDeletedToggle("?overall=1")).toBe(false)
})
