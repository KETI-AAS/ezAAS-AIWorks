// 가짜 fetch 로 본 것: 등록 서비스 답 → 화면 줄 · 꺼진 단추 까닭. 못 보는 것: 실제 등록 서비스 응답 꼴 · 실제 저장소 멈춤에서 화면이 먼저 뜨는가(끝 시험이 본다).
import { afterEach, expect, test, vi } from "vitest"

import { REFERENCE_TIMEOUT_MS } from "@/lib/registry/registrations"

import type { InputField } from "./contract"
import { loadReferenceRows } from "./reference-source"

const INPUTS: InputField[] = [{ name: "Torque [Nm]", dtype: "float", required: true }]
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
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
  expect(ready.origin).toBe("reference")
  expect(String(f.mock.calls[0][0])).toBe("http://reg.test/model-registrations/7/reference-input")

  f.mockReturnValueOnce(json({ state: "missing", file: "reference/input.json" }))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("모델에 예시 입력이 없습니다")

  f.mockReturnValueOnce(json({ state: "unreadable", file: "reference/input.json", reason: "reference_bad_json" }))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("reference_bad_json")

  f.mockRejectedValueOnce(new Error("down"))
  expect((await loadReferenceRows(7, INPUTS)).unavailable).toContain("닿지 못했습니다")

  // 저장소 순간 막힘은 1초 뒤 한 번 더 읽는다 — 두 번 다 막히면 그 까닭을 보인다
  f.mockReturnValueOnce(json({ error: { code: "registration.store_unavailable", message: "저장소" } }, 503))
  f.mockReturnValueOnce(json({ error: { code: "registration.store_unavailable", message: "저장소" } }, 503))
  const down = (await loadReferenceRows(7, INPUTS)).unavailable
  expect(down).toContain("예시 입력을 읽지 못했습니다")
  expect(down).toContain("등록 서비스 응답 오류")
  expect(down).not.toContain("registration.store_unavailable")

  vi.useFakeTimers()
  f.mockImplementationOnce(
    (_url: unknown, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
  )
  const pending = loadReferenceRows(7, INPUTS)
  await vi.advanceTimersByTimeAsync(REFERENCE_TIMEOUT_MS)
  expect((await pending).unavailable).toContain("5초 안에 답하지 않았습니다")
  expect(f.mock.calls.at(-1)?.[1].signal).toBeInstanceOf(AbortSignal)
})

test("저장소 순간 막힘(503 store_unavailable)은 1초 뒤 한 번 더 읽어 되면 줄을 보인다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)
  f.mockReturnValueOnce(json({ error: { code: "registration.store_unavailable", message: "저장소" } }, 503))
  f.mockReturnValueOnce(json({ ai_model_version_id: 7, state: "ready", file: "reference/input.json", rows: [{ "Torque [Nm]": 1.5 }] }))
  const got = await loadReferenceRows(7, INPUTS)
  expect(got.rows).toHaveLength(1)
  expect(got.unavailable).toBeUndefined()
  expect(f).toHaveBeenCalledTimes(2)
})
