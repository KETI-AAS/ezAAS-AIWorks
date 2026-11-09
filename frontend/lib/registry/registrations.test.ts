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
