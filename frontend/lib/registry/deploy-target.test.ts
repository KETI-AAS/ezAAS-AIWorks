import { afterEach, expect, test, vi } from "vitest"

import { resolveDeployTarget } from "./deploy-target"

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))
const row = {
  ai_model_version_id: 17,
  ai_model_id: 5,
  name: "올린 모델",
  task_type: "classification",
  created_at: "2026-11-09T00:00:00Z",
  aas_composition_id: 9,
  aas_identifier: "urn:x",
  aas_version_label: "1",
  dataset: { ai_dataset_id: 7, name: "d", product_aas_identifier: "urn:d", undecided: false, current_aid_version_id: 2, current_version: "v1" },
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("reg-<판> 은 등록 서비스 행으로 연결을 만들고(DE_BINDINGS 안 봄), 없으면 not_found · 닿지 못하면 unavailable, 견본 id 는 DE_BINDINGS", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "1")
  vi.stubEnv("DE_BINDINGS", JSON.stringify({ "reg-17": { versionId: 99, compositionId: 99 }, "predictive-maintenance": { versionId: 3, compositionId: 4 } }))
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, row))
  expect(await resolveDeployTarget("reg-17")).toEqual({
    kind: "registered",
    model: { id: "reg-17", name: "올린 모델" },
    binding: { versionId: 17, compositionId: 9 },
  })
  expect(String(f.mock.calls[0][0])).toBe("http://reg.test/model-registrations/17")

  f.mockReturnValueOnce(json(404, { error: { code: "registration.not_found", message: "x", retryable: false } }))
  expect(await resolveDeployTarget("reg-18")).toEqual({ kind: "not_found" })
  f.mockRejectedValueOnce(new TypeError("fetch failed"))
  expect((await resolveDeployTarget("reg-19")).kind).toBe("unavailable")

  for (const bad of ["reg-0", "reg-01", "reg-x", "no-such-model"]) expect(await resolveDeployTarget(bad)).toEqual({ kind: "not_found" })
  expect(f).toHaveBeenCalledTimes(3) // 꼴이 아닌 id 는 서비스를 부르지 않는다

  const sample = await resolveDeployTarget("predictive-maintenance")
  expect(sample).toMatchObject({ kind: "sample", binding: { versionId: 3, compositionId: 4 } })
})
