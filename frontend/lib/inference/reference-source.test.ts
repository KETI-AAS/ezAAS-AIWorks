// 가짜 fetch 로 본 것: 등록 서비스 답 → 화면 줄 · 꺼진 단추 까닭. 못 보는 것: 실제 등록 서비스 응답 꼴(끝 시험이 본다).
import { afterEach, expect, test, vi } from "vitest"

import type { InputField } from "./contract"
import { loadReferenceRows } from "./reference-source"

const INPUTS: InputField[] = [{ name: "Torque [Nm]", dtype: "float", required: true }]
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("등록 서비스 답을 화면 줄 · 꺼진 단추 까닭으로 바꾼다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)
  const rows = [1, 2, 3, 4, 5].map((n) => ({ "Torque [Nm]": n + 0.5 }))

  f.mockReturnValueOnce(json({ ai_model_version_id: 7, state: "ready", file: "reference/input.json", rows }))
  const ready = await loadReferenceRows(7, INPUTS)
  expect(ready.rows).toHaveLength(5)
  expect(ready.note).toContain("5줄")
  expect(String(f.mock.calls[0][0])).toBe("http://reg.test/model-registrations/7/reference-input")

  f.mockReturnValueOnce(json({ state: "missing", file: "reference/input.json" }))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("reference/input.json 이 없다")

  f.mockReturnValueOnce(json({ state: "unreadable", file: "reference/input.json", reason: "reference_bad_json" }))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("reference_bad_json")

  f.mockRejectedValueOnce(new Error("down"))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("닿지 못했다")
})
