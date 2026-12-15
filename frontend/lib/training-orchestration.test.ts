// registry 0291 — 학습 워크벤치가 코드에 박힌 예시 모델 없이 등록된 모델의 AAS 에서 입력 정의를 읽는다.
// 서버 · 네트워크 없음: fetch 와 DatasetEngine 연결층(dataset-orchestration)은 모의로 바꾼다.
// 요구조건 캐시(requirementCache)가 모델 번호 열쇠의 모듈 전역이라, 경우마다 다른 모델 번호를 쓴다.
import { afterEach, describe, expect, it, vi } from "vitest"

import { models } from "@/lib/registry-data"
import type { Model } from "@/lib/registry-data"

const parseRequirements = vi.fn(async (env: unknown) => ({ requirement_set_id: "rs-1", inputs: [], env }))
vi.mock("@/lib/api/dataset-orchestration", () => ({
  OrchestrationError: class OrchestrationError extends Error {},
  ingestion: {},
  mapping: { parseRequirements: (env: unknown) => parseRequirements(env) },
}))

import * as orchestration from "@/lib/training-orchestration"
import { NeedsModelAasError, findTrainingModel, resolveModelRequirements } from "@/lib/training-orchestration"

// 텐서 입력 모델(칸 하나로 못 읽는 모양)
const tensorModel = (id: string): Model =>
  ({ id, name: `모델 ${id}`, version: "1", inputs: [{ name: "x", type: "float", shape: "[1,64]", description: "" }], outputs: [] }) as unknown as Model

const calls: string[] = []
const respond = (routes: Record<string, unknown | null>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url)
      const hit = Object.entries(routes).find(([k]) => url.includes(k))
      if (!hit || hit[1] === null) return { ok: false, json: async () => null }
      return { ok: true, json: async () => hit[1] }
    }),
  )

afterEach(() => {
  vi.unstubAllGlobals()
  parseRequirements.mockClear()
  calls.length = 0
})

describe("등록된 모델 AAS 에서 입력 정의 읽기", () => {
  it("등록 AAS 가 있으면 그것으로 읽고 로컬 /aas 파일은 부르지 않는다", async () => {
    respond({ "/api/catalog/models/9001": { environment: { submodels: [] } } })
    const r = await resolveModelRequirements(tensorModel("reg-9001"))
    expect(r.source).toBe("model-aas")
    expect(parseRequirements).toHaveBeenCalledTimes(1)
    expect(calls).toEqual(["/api/catalog/models/9001"])
  })

  it("업로드한 AAS 파일이 있으면 등록 AAS 를 부르지 않는다", async () => {
    respond({})
    const file = new File([JSON.stringify({ submodels: [] })], "up.json")
    const r = await resolveModelRequirements(tensorModel("reg-9002"), file)
    expect(r.source).toBe("uploaded-aas")
    expect(calls).toEqual([])
  })

  it("등록 AAS 가 없고(missing) 텐서 입력이면 까닭과 함께 AAS 올리기 안내를 낸다", async () => {
    respond({ "/api/catalog/models/9003": { environment: null, environment_omitted: "missing" } })
    const err = await resolveModelRequirements(tensorModel("reg-9003")).catch((e) => e)
    expect(err).toBeInstanceOf(NeedsModelAasError)
    expect(err.message).toContain("등록된 모델에 AAS 가 없습니다")
    expect(err.message).toContain("AAS(JSON)를 올려 주세요")
    expect(calls.some((u) => u.startsWith("/aas/"))).toBe(true)
  })

  it("등록 AAS 가 너무 크면(too_large) 그 까닭을 안내에 싣는다", async () => {
    respond({ "/api/catalog/models/9004": { environment: null, environment_omitted: "too_large" } })
    const err = await resolveModelRequirements(tensorModel("reg-9004")).catch((e) => e)
    expect(err).toBeInstanceOf(NeedsModelAasError)
    expect(err.message).toContain("너무 커서")
  })

  it("까닭 값이 낯설면 문구를 더하지 않는다", async () => {
    respond({ "/api/catalog/models/9005": { environment: null, environment_omitted: "zzz" } })
    const err = await resolveModelRequirements(tensorModel("reg-9005")).catch((e) => e)
    expect(err).toBeInstanceOf(NeedsModelAasError)
    expect(err.message.startsWith("모델 reg-9005의 입력은")).toBe(true)
  })
})

describe("학습 모델 찾기", () => {
  it("페이지가 넘긴 등록 모델 목록에서 번호로 찾는다", () => {
    const m = tensorModel("reg-9100")
    expect(findTrainingModel("reg-9100", [m])).toBe(m)
  })

  it("견본 모델 번호는 레지스트리 견본과 같은 값을 돌려준다", () => {
    expect(findTrainingModel(models[0].id)).toBe(models[0])
  })

  it("목록에도 견본에도 없으면 undefined", () => {
    expect(findTrainingModel("reg-9999", [])).toBeUndefined()
  })
})

describe("코드에 박힌 예시 모델", () => {
  it("이 모듈은 예시 모델 상수를 내보내지 않는다", () => {
    const names = Object.keys(orchestration)
    expect(names).not.toContain("ORCHESTRATION_MODELS")
    expect(names).not.toContain("PCB_ETCHING_MODEL")
  })
})
