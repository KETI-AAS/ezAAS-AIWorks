// registry 0302: 등록 201 뒤 데이터셋 공개 범위 저장 한 걸음 — 저장됨 · 넘김(데이터셋 없음) · 실패(성공처럼 보이지 않음).
import { afterEach, describe, expect, it, vi } from "vitest"

import { DATASET_CARD_TIMEOUT_MS, saveDatasetVisibility, TIMEOUT_CODE, type RegResult } from "@/lib/register/client"
import { NO_DATASET, saveDatasetVisibilityStep, showThenSaveDatasetVisibility, type DatasetVisibilitySave } from "@/lib/register/dataset-visibility"

afterEach(() => {
  vi.unstubAllGlobals()
})

const fail = (code: string, message: string): RegResult<unknown> => ({ ok: false, error: { status: 409, code, message } })

describe("데이터셋 공개 범위 저장", () => {
  it("중계 길로 본문 {visibility} 만 보낸다", async () => {
    const calls: { url: string; body: unknown }[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) })
      return new Response("{}", { status: 200 })
    }))
    await saveDatasetVisibility(41, "private")
    expect(calls).toEqual([{ url: "/api/model-registrations/41/dataset-card", body: { visibility: "private" } }])
  })

  it("성공이면 saved", async () => {
    const save = vi.fn(async () => ({ ok: true as const, data: {} }))
    expect(await saveDatasetVisibilityStep(41, "public", save)).toEqual({ state: "saved", visibility: "public" })
    expect(save).toHaveBeenCalledWith(41, "public")
  })

  it("데이터셋이 없으면(409 no_dataset) 넘긴다 · 보낼 값이 없으면 부르지 않는다", async () => {
    expect(await saveDatasetVisibilityStep(41, "public", async () => fail(NO_DATASET, "이 등록에는 데이터셋이 없다"))).toEqual({ state: "skipped" })
    const save = vi.fn()
    expect(await saveDatasetVisibilityStep(41, null, save)).toEqual({ state: "skipped" })
    expect(save).not.toHaveBeenCalled()
  })

  it("그 밖 실패는 failed — 서비스 말을 그대로 싣고, 다시 시도할 값을 남긴다", async () => {
    const r = await saveDatasetVisibilityStep(41, "private", async () => fail("registration.not_owner", "등록한 사람만 바꿀 수 있다"))
    expect(r).toEqual({ state: "failed", visibility: "private", message: "등록한 사람만 바꿀 수 있다" })
  })
})

// 답하지 않는 서버: 시간 상한(signal)이 끊을 때까지 기다렸다가 fetch 처럼 거절한다.
function hangingFetch() {
  return vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError")))
  }))
}

describe("늦은 응답(a8 12-10 · 15초 상한)", () => {
  it("상한은 15초", () => {
    expect(DATASET_CARD_TIMEOUT_MS).toBe(15_000)
  })

  it("상한을 넘기면 「응답이 늦습니다」 실패로 끝난다(멈춰 기다리지 않음)", async () => {
    vi.stubGlobal("fetch", hangingFetch())
    const r = await saveDatasetVisibility(41, "public", 20)
    expect(r).toEqual({ ok: false, error: { status: 0, code: TIMEOUT_CODE, message: "응답이 늦습니다" } })
  })

  it("결과 화면은 먼저(저장 중) — 늦은 응답은 실패 갈래 · 다시 시도할 값이 남는다", async () => {
    vi.stubGlobal("fetch", hangingFetch())
    const shown: DatasetVisibilitySave[] = []
    const done = showThenSaveDatasetVisibility(41, "private", (s) => shown.push(s), (v, vis) => saveDatasetVisibility(v, vis, 20))
    expect(shown).toEqual([{ state: "saving", visibility: "private" }]) // 저장이 끝나기 전에 이미 알림
    await done
    expect(shown[1]).toEqual({ state: "failed", visibility: "private", message: "응답이 늦습니다" })
  })
})
