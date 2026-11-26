// 가짜 fetch 로 본다: 실제 엔진이 이 모양으로 답하는지는 못 본다(그것은 시험 스택 끝 시험이 본다).
import { afterEach, expect, test, vi } from "vitest"

const readFile = vi.fn()
vi.mock("node:fs/promises", () => ({
  readFile: (...a: unknown[]) => readFile(...a),
  default: { readFile: (...a: unknown[]) => readFile(...a) },
}))

import { loadContract } from "./contract-source"
import { inferenceEntryFor } from "./readiness"

const SPEC = {
  ai_model_version_id: 2,
  prepared: true,
  modality: "tabular",
  problem_type: "classification",
  features: [{ name: "Air temperature [K]", dtype: "float", is_required: true }],
  output_contract: { element: "number", outputs: [{ name: "Machine failure" }] },
  provenance: "real",
}
const VERSION = { ai_model_version_id: 2, prepare: null, serving: { state: "on", desired_state: "on", changed_at: null }, readiness: { state: "ready" } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  readFile.mockReset()
})

test("판 번호로 엔진 두 경로만 읽고 실패해도 개발 AAS 를 읽지 않으며 묶이지 않은 모델만 시드 파일을 읽는다", async () => {
  vi.stubEnv("DE_BINDINGS", JSON.stringify({ "bound-model": { versionId: 2, compositionId: 3 } }))
  vi.stubEnv("DE_API_URL", "http://engine.test")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "7")
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => (url.endsWith("/input-contract") ? json(SPEC) : json(VERSION)))
  vi.stubGlobal("fetch", fetchMock)

  const ok = await loadContract(2)
  expect(ok).toMatchObject({ ok: true, contract: { source: "engine", versionId: 2 } })
  expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual([
    "http://engine.test/model-versions/2",
    "http://engine.test/model-versions/2/input-contract",
  ])
  for (const c of fetchMock.mock.calls) expect((c[1] as RequestInit).headers).toEqual({ "x-actor-user-id": "7" })

  vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "x.down" } }, 503)))
  const down = await loadContract(2)
  expect(down).toMatchObject({ ok: false, source: "engine" })
  expect(down.ok ? "" : down.problems[0].message).toBe("AI 엔진에서 입력 명세를 읽지 못했다(상태 503, 코드 x.down).")
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("refused") }))
  expect(await loadContract(2)).toMatchObject({ ok: false, source: "engine" })
  expect(readFile).not.toHaveBeenCalled()

  vi.stubGlobal("fetch", fetchMock)
  expect(await inferenceEntryFor("bound-model")).toEqual({ state: "ready" })
  expect(readFile).not.toHaveBeenCalled()
  readFile.mockRejectedValue(new Error("ENOENT"))
  expect(await inferenceEntryFor("free-model")).toMatchObject({ state: "no_contract", source: "aas" })
  expect(readFile).toHaveBeenCalledTimes(1)
})
