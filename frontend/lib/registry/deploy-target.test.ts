import { afterEach, expect, test, vi } from "vitest"

import { isUnregisteredDeploy, resolveDeployTarget, UNREGISTERED_MODEL_HEADLINE, UNREGISTERED_MODEL_REASON } from "./deploy-target"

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
    datasetName: "d",
  })
  expect(String(f.mock.calls[0][0])).toBe("http://reg.test/model-registrations/17")

  f.mockReturnValueOnce(json(404, { error: { code: "registration.not_found", message: "x", retryable: false } }))
  f.mockReturnValueOnce(json(404, { error: { code: "catalog.not_found", message: "x", retryable: false } }))
  expect(await resolveDeployTarget("reg-18")).toEqual({ kind: "not_found" })
  f.mockRejectedValueOnce(new TypeError("fetch failed"))
  expect((await resolveDeployTarget("reg-19")).kind).toBe("unavailable")

  for (const bad of ["reg-0", "reg-01", "reg-x", "no-such-model"]) expect(await resolveDeployTarget(bad)).toEqual({ kind: "not_found" })
  expect(f).toHaveBeenCalledTimes(4) // 등록 행이 없으면 목록 읽기를 한 번 더 · 꼴이 아닌 id 는 서비스를 부르지 않는다

  const sample = await resolveDeployTarget("predictive-maintenance")
  expect(sample).toMatchObject({ kind: "sample", binding: { versionId: 3, compositionId: 4 } })
})

test("작업대 안내: 등록 행 없는 올린 판(reg-<판>)만 안내 대상이고, 있음 · 견본 없음 · 서버 못 닿음은 아니다", () => {
  expect(isUnregisteredDeploy("reg-18", { kind: "not_found" })).toBe(true)
  // 견본 id 의 없음은 그대로 404
  expect(isUnregisteredDeploy("no-such-model", { kind: "not_found" })).toBe(false)
  expect(isUnregisteredDeploy("reg-0", { kind: "not_found" })).toBe(false)
  // 등록 행이 있거나(registered) 서버에 못 닿았으면(unavailable — 모름) 안내가 아니다
  expect(isUnregisteredDeploy("reg-17", { kind: "registered", model: { id: "reg-17", name: "x" }, binding: { versionId: 17, compositionId: 9 } })).toBe(false)
  expect(isUnregisteredDeploy("reg-17", { kind: "unavailable", message: "m" })).toBe(false)
})

test("등록 행 없는 판: 짝 있는 이미지 · 음성만 목록의 짝 번호로 잇고, 표 입력 · 짝 없음은 그대로 not_found", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)
  const missing = () => json(404, { error: { code: "registration.not_found", message: "x", retryable: false } })
  const detail = (modality: string, pair: object | null) =>
    json(200, { ai_model_id: 3, first_version_id: 41, name: "파일 모델", version_count: 1, versions: [], pairs: [], pair, serving: { readiness_state: "ready", modality } })

  for (const modality of ["image", "audio"]) {
    f.mockReturnValueOnce(missing()).mockReturnValueOnce(detail(modality, { aas_composition_id: 39 }))
    expect(await resolveDeployTarget("reg-41")).toEqual({ kind: "registered", model: { id: "reg-41", name: "파일 모델" }, binding: { versionId: 41, compositionId: 39 } })
  }
  expect(String(f.mock.calls[1][0])).toBe("http://reg.test/catalog/models/41")

  f.mockReturnValueOnce(missing()).mockReturnValueOnce(detail("tabular", { aas_composition_id: 39 }))
  expect(await resolveDeployTarget("reg-41")).toEqual({ kind: "not_found" })
  f.mockReturnValueOnce(missing()).mockReturnValueOnce(detail("image", null))
  expect(await resolveDeployTarget("reg-41")).toEqual({ kind: "not_found" })
})

test("작업대 안내 글", () => {
  expect(UNREGISTERED_MODEL_HEADLINE).toBe("등록되지 않은 모델입니다")
  expect(UNREGISTERED_MODEL_REASON).toBe("엔진에만 있는 버전이라 이 화면에서 쓸 수 없습니다")
})

test("학습으로 생긴 뒤 판(reg-<뒤 판>): 모델 이름 · 짝으로 그 뒤 판에 연결하고 등록한 판 번호를 함께 준다(0171)", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)
  f.mockReturnValueOnce(json(200, { ...row, ai_model_version_id: 57, registered_version_id: 47, later_version: true, later_versions: [] }))
  expect(await resolveDeployTarget("reg-57")).toEqual({
    kind: "registered",
    model: { id: "reg-57", name: "올린 모델" },
    binding: { versionId: 57, compositionId: 9 },
    datasetName: "d",
    registeredVersionId: 47,
  })
  // 첫 판 행(later_version=false · 등록한 판이 자기 자신)은 전과 같은 꼴
  f.mockReturnValueOnce(json(200, { ...row, registered_version_id: 17, later_version: false }))
  expect(await resolveDeployTarget("reg-17")).toEqual({ kind: "registered", model: { id: "reg-17", name: "올린 모델" }, binding: { versionId: 17, compositionId: 9 }, datasetName: "d" })
})
