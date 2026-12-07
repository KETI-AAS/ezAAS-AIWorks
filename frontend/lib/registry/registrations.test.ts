import { afterEach, expect, test, vi } from "vitest"

import { getRegistration, listRegistrations } from "./registrations"

const row = (id: number) => ({
  ai_model_version_id: id,
  ai_model_id: 1,
  name: "m",
  task_type: "classification",
  created_at: "2026-11-09T00:00:00Z",
  aas_composition_id: 3,
  aas_identifier: "urn:x",
  aas_version_label: "1",
  dataset: { ai_dataset_id: 7, name: "d", product_aas_identifier: null, undecided: false, current_aid_version_id: 2, current_version: "v1" },
})
const SOURCE = { aasx_source: "mirror+hub", aasx_sha256: "b".repeat(64), hub_attachments: { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1, bad: "x" } } }
const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("등록 서비스 읽기: ok · not_found · unreachable · 꼴 틀림은 error, 머리글과 no-store", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, { items: [row(2), row(1)] }))
  const ok = await listRegistrations(10)
  expect(ok.kind === "ok" && ok.items.map((r) => r.ai_model_version_id)).toEqual([2, 1])
  const [url, init] = f.mock.calls[0]
  expect(url).toBe("http://reg.test/model-registrations?limit=10")
  expect(init.cache).toBe("no-store")
  expect(init.headers["X-Actor-User-Id"]).toBe("42")

  f.mockReturnValueOnce(json(200, row(5)))
  expect(await getRegistration(5)).toMatchObject({ kind: "ok", item: { ai_model_version_id: 5 } })

  f.mockReturnValueOnce(json(404, { error: { code: "registration.not_found" } }))
  expect(await getRegistration(9)).toEqual({ kind: "not_found" })

  f.mockRejectedValueOnce(new Error("ECONNREFUSED"))
  expect(await listRegistrations()).toEqual({ kind: "unreachable" })

  f.mockReturnValueOnce(json(200, { items: [{ ...row(1), dataset: null }] }))
  expect(await listRegistrations()).toMatchObject({ kind: "error", code: "registrations.bad_shape" })
  f.mockReturnValueOnce(json(500, { error: { code: "db.down", message: "x" } }))
  expect(await listRegistrations()).toMatchObject({ kind: "error", code: "db.down" })
})

test("0161: 행의 AASX 출처 셋을 읽어 주고, 옛 행 · 이상한 값은 없음으로 두며 행 전체를 거절하지 않는다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, { ...row(5), ...SOURCE }))
  const got = await getRegistration(5)
  expect(got.kind === "ok" && got.item).toMatchObject({
    aasx_source: "mirror+hub",
    aasx_sha256: "b".repeat(64),
    hub_attachments: { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } }, // 숫자가 아닌 까닭 수는 버린다
  })

  f.mockReturnValueOnce(json(200, row(6))) // 옛 행: 칸이 없다
  const old = await getRegistration(6)
  expect(old.kind === "ok" && old.item).toMatchObject({ aasx_source: null, aasx_sha256: null, hub_attachments: null })

  f.mockReturnValueOnce(json(200, { ...row(7), aasx_source: "ftp", aasx_sha256: 3, hub_attachments: { packed: "2", unmatched: 0 } }))
  const odd = await getRegistration(7)
  expect(odd.kind === "ok" && odd.item).toMatchObject({ aasx_source: null, aasx_sha256: null, hub_attachments: null })
})

test("0245: 행의 training_dataset 을 읽어 주고, 옛 행은 칸 없음 · 모르는 꼴은 null 이며 행 전체를 거절하지 않는다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, { ...row(5), training_dataset: { state: "column_mismatch", missing: ["A"], extra: ["B", 3] } }))
  const mm = await getRegistration(5)
  expect(mm.kind === "ok" && mm.item.training_dataset).toEqual({ state: "column_mismatch", missing: ["A"], extra: ["B"] })

  f.mockReturnValueOnce(json(200, { ...row(6), training_dataset: { state: "linked", ai_ready_dataset_id: 9 } }))
  const lk = await getRegistration(6)
  expect(lk.kind === "ok" && lk.item.training_dataset).toEqual({ state: "linked", ai_ready_dataset_id: 9 })

  f.mockReturnValueOnce(json(200, row(7))) // 옛 행: 칸이 없다
  const old = await getRegistration(7)
  expect(old.kind === "ok" && "training_dataset" in old.item).toBe(false)

  f.mockReturnValueOnce(json(200, { ...row(8), training_dataset: { state: "from_the_future" } }))
  const odd = await getRegistration(8)
  expect(odd.kind === "ok" && odd.item.training_dataset).toBeNull()

  f.mockReturnValueOnce(json(200, { items: [{ ...row(9), training_dataset: null }, { ...row(10), training_dataset: "garbled" }] }))
  const list = await listRegistrations()
  expect(list.kind === "ok" && list.items.map((i) => i.training_dataset)).toEqual([null, null])
})
