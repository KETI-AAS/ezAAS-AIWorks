import { expect, test } from "vitest"

import { toModel } from "@/lib/registry/catalog-adapter"
import { modelItem } from "@/lib/registry/catalog-fixtures"
import { sortByValueDesc, sortModels } from "@/lib/registry/model-sort"
import { models } from "@/lib/registry-data"

const real = (id: number, over = {}) => toModel(modelItem({ ai_model_id: id, first_version_id: id, latest_version: { ai_model_version_id: id, version: "1.0", created_at: `2026-11-0${id}T00:00:00+00:00` }, ...over }))
const ids = (list: { id: string }[]) => list.map((m) => m.id)

test("값이 있는 줄이 앞(큰 값 먼저), 값이 없는 줄은 뒤에서 들어온 순서를 지킨다", () => {
  const rows = [{ n: "a", v: undefined }, { n: "b", v: 3 }, { n: "c", v: NaN }, { n: "d", v: 5 }, { n: "e", v: undefined }, { n: "f", v: 3 }]
  expect(sortByValueDesc(rows, (r) => r.v).map((r) => r.n)).toEqual(["d", "b", "f", "a", "c", "e"])
})

test("성능순: 성능 칸이 없는 진짜 줄은 값 있는 줄 뒤에서 최신순 그대로", () => {
  const list = [real(5, { metrics: {} }), real(4, { metrics: { accuracy: 0.9 } }), real(3, { metrics: {} }), real(2, { metrics: { accuracy: 0.95 } })]
  expect(ids(sortModels(list, "performance"))).toEqual(["reg-2", "reg-4", "reg-5", "reg-3"])
})

test("사용량순: 진짜 줄은 사용량 값이 없으므로 순서가 바뀌지 않는다(최신순 5 · 4 · 3 · 2 · 1 그대로)", () => {
  const list = [5, 4, 3, 2, 1].map((n) => real(n))
  expect(ids(sortModels(list, "usage"))).toEqual(["reg-5", "reg-4", "reg-3", "reg-2", "reg-1"])
})

test("사용량순: 값이 있는 견본 줄이 앞, 진짜 줄은 그 뒤에서 순서 그대로", () => {
  const sample = models.slice(0, 2)
  const list = [real(2), sample[0], real(1), sample[1]]
  const out = ids(sortModels(list, "usage"))
  expect(out.slice(2)).toEqual(["reg-2", "reg-1"])
  expect(new Set(out.slice(0, 2))).toEqual(new Set(sample.map((m) => m.id)))
})

test("최신순: 날짜 큰 줄이 앞, 같은 날짜 · 날짜 없음은 들어온 순서", () => {
  const list = [real(1), real(3), real(2), real(4, { latest_version: null })]
  expect(ids(sortModels(list, "latest")).slice(0, 3)).toEqual(["reg-3", "reg-2", "reg-1"])
})

test("최신순은 진짜 줄의 시각(sortTime)까지 본다 — 같은 날 등록한 것도 늦은 것이 앞", () => {
  const at = (id: string, iso: string) => ({ id, accuracy: NaN, sortTime: Date.parse(iso), versions: [{ version: "1", date: iso.slice(0, 10), author: "", changes: "" }] }) as never
  const items = [at("reg-1", "2026-11-27T09:00:00Z"), at("reg-2", "2026-11-27T15:30:00Z"), at("reg-3", "2026-11-27T12:00:00Z")]
  expect(sortModels(items, "latest").map((m: { id: string }) => m.id)).toEqual(["reg-2", "reg-3", "reg-1"])
})
