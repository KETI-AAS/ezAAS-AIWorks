// 0279: 브라우저가 꾸민 행위자 · 서버 사이 비밀 머리글이 서비스 · 엔진 · DatasetEngine 에 닿지 않는다(v1 화면 중계 전부).
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { relayGetToRegistry, relayToRegistry } from "@/lib/registry/relay"

import { GET as jobsGet } from "./admin/jobs/route"
import { GET as datasetGet, POST as datasetPost } from "./dataset-engine/[...path]/route"
import { GET as deployEngineGet, POST as deployEnginePost } from "./deploy-engine/[...path]/route"
import { POST as inputsPost } from "./inference-inputs/route"
import { POST as overridesPost } from "./model-registrations/[versionId]/overrides/route"
import { POST as preparePost } from "./model-registrations/[versionId]/prepare/route"
import { POST as trainContractPost } from "./model-registrations/[versionId]/train-contract/route"
import { POST as registrationPost } from "./train-runs/[id]/registration/route"

const FAKE_TOKEN = "fake-relay-token-for-test"
const EVIL = { "X-Actor-User-Id": "999", "X-Aiworks-Relay-Token": "guess", Cookie: "s=1" }
const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("REGISTRY_ENGINE_URL", "http://registry.test:8102")
  vi.stubEnv("DEPLOY_ENGINE_URL", "http://de.test:8000")
  vi.stubEnv("DATASET_ENGINE_URL", "http://ds.test:8002")
  vi.stubEnv("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "42")
  vi.stubEnv("AIWORKS_RELAY_TOKEN", FAKE_TOKEN)
  fetchMock.mockImplementation(async () => new Response("{}", { headers: { "content-type": "application/json" } }))
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const sent = () => fetchMock.mock.calls[0][1].headers as Headers
const post = (url: string, extra: Record<string, string> = {}) => new Request(url, { method: "POST", body: "{}", headers: { ...EVIL, ...extra } })

function expectRegistry() {
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(sent().get("x-actor-user-id")).toBe("42")
  expect(sent().get("x-aiworks-relay-token")).toBe(FAKE_TOKEN)
  expect(sent().get("cookie")).toBeNull()
}

test("등록 서비스로 가는 중계: 서버값 행위자 · 서버 사이 비밀만 간다", async () => {
  const cases: [string, () => Promise<Response>][] = [
    ["inference-inputs", () => inputsPost(post("http://x/api/inference-inputs", { "x-file-name": "a.png" }))],
    ["overrides", () => overridesPost(post("http://x/api/model-registrations/7/overrides"), { params: Promise.resolve({ versionId: "7" }) })],
    ["prepare", () => preparePost(post("http://x/api/model-registrations/7/prepare"), { params: Promise.resolve({ versionId: "7" }) })],
    ["train-contract", () => trainContractPost(post("http://x/api/model-registrations/7/train-contract"), { params: Promise.resolve({ versionId: "7" }) })],
    ["registration", () => registrationPost(post("http://x/api/train-runs/5/registration", { "x-model-name": "m" }), { params: Promise.resolve({ id: "5" }) })],
    ["relayToRegistry", () => relayToRegistry(post("http://x/api/model-registrations"), "/model-registrations", ["content-type", "x-actor-user-id"])],
    ["relayGetToRegistry", () => relayGetToRegistry(new Request("http://x/api/model-registrations", { headers: EVIL }), "/model-registrations", ["limit"])],
  ]
  for (const [name, call] of cases) {
    fetchMock.mockClear()
    await call()
    try {
      expectRegistry()
    } catch (e) {
      throw new Error(`${name}: ${(e as Error).message}`)
    }
  }
})

test("엔진 중계(de · admin/jobs): 서버값 행위자만 가고 서버 사이 비밀은 보내지 않는다", async () => {
  await deployEngineGet(new Request("http://x/api/deploy-engine/healthz", { headers: EVIL }), { params: Promise.resolve({ path: ["healthz"] }) })
  await deployEnginePost(post("http://x/api/deploy-engine/model-versions/17/review/approve"), { params: Promise.resolve({ path: ["model-versions", "17", "review", "approve"] }) })
  await jobsGet(new Request("http://x/api/admin/jobs", { headers: EVIL }))
  expect(fetchMock).toHaveBeenCalledTimes(3)
  for (const call of fetchMock.mock.calls) {
    const h = call[1].headers as Headers
    expect(h.get("x-actor-user-id")).toBe("42")
    expect(h.has("x-aiworks-relay-token")).toBe(false)
    expect(h.get("cookie")).toBeNull()
  }
})

test("DatasetEngine 중계: 행위자 · 서버 사이 비밀은 어느 쪽도 가지 않는다(남의 팀 서비스에 비밀을 보내지 않는다)", async () => {
  await datasetGet(new Request("http://x/api/dataset-engine/mapping/specs/suggest", { headers: EVIL }), { params: Promise.resolve({ path: ["mapping", "specs", "suggest"] }) })
  await datasetPost(post("http://x/api/dataset-engine/mapping/builds", { "content-type": "application/json" }), { params: Promise.resolve({ path: ["mapping", "builds"] }) })
  expect(fetchMock).toHaveBeenCalledTimes(2)
  for (const call of fetchMock.mock.calls) {
    const h = call[1].headers as Headers
    for (const name of ["x-actor-user-id", "x-aiworks-relay-token", "cookie"]) expect(h.has(name), name).toBe(false)
  }
})
