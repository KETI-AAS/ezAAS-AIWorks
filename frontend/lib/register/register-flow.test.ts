import { describe, expect, it, vi } from "vitest"

import type { RegError, RegResult, Registered } from "@/lib/register/client"
import type { DatasetCardBody } from "@/lib/register/dataset-card"
import { cardSaveView, CARD_FAILED_LINE, CARD_SAVED_LINE, initialCardSave, registerThenSaveCard, resaveDatasetCard } from "@/lib/register/register-flow"

const registered = (aid: number): Registered =>
  ({ ai_model_id: 1, ai_model_version_id: 17, aas_composition_id: 1, aas_instance_id: 1, prepare: null, prepare_error: null, skipped: [], dataset: { ai_dataset_id: 9, aid_version_id: aid, name: "d", version: "1.0", reused: false, notes: [] } }) as Registered
const ok = <T,>(data: T): RegResult<T> => ({ ok: true, data })
const fail = (message: string): RegResult<never> => ({ ok: false, error: { status: 503, code: "registration.service_unreachable", message } as RegError })
const body: DatasetCardBody = { summary: "개요", keywords: ["제조"], visibility: "private" }

describe("등록 한 번의 일: 성공한 뒤 데이터셋 글 저장", () => {
  it("등록이 성공하고 데이터셋 판이 정해졌으면 그 판 번호로 같은 몸통을 한 번 저장한다", async () => {
    const save = vi.fn().mockResolvedValue(ok({ status: "written" }))
    const run = await registerThenSaveCard(async () => ok(registered(8)), body, save)
    expect(save).toHaveBeenCalledExactlyOnceWith(17, body)
    expect(run.card).toEqual({ body, error: null })
    expect(run.reg.ok).toBe(true)
  })

  it("데이터셋 판 번호가 없으면(미정 0 · 빠짐) · 몸통이 없으면 · 등록이 실패하면 저장을 부르지 않는다", async () => {
    const save = vi.fn()
    expect((await registerThenSaveCard(async () => ok(registered(0)), body, save)).card).toBeNull()
    const noDataset = { ...registered(8), dataset: undefined } as unknown as Registered
    expect((await registerThenSaveCard(async () => ok(noDataset), body, save)).card).toBeNull()
    expect((await registerThenSaveCard(async () => ok(registered(8)), null, save)).card).toBeNull()
    const failed = await registerThenSaveCard(async () => fail("등록 실패"), body, save)
    expect(failed.card).toBeNull()
    expect(failed.reg.ok).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it("저장이 실패해도 등록은 성공 그대로이고 몸통과 서비스 문구가 남는다", async () => {
    const run = await registerThenSaveCard(async () => ok(registered(8)), body, async () => fail("서버에 연결하지 못했습니다."))
    expect(run.reg.ok).toBe(true)
    expect(run.card).toEqual({ body, error: "서버에 연결하지 못했습니다." })
  })
})

describe("결과 화면의 「다시 저장」", () => {
  it("저장을 못 했을 때만 한 줄과 단추가 보이고, 잘 남겼거나 몸통이 없으면(주소로 다시 연 결과) 아무것도 없다", () => {
    expect(initialCardSave(null)).toBeNull()
    expect(initialCardSave({ body, error: null })).toBeNull()
    const failed = initialCardSave({ body, error: "서버에 연결하지 못했습니다." })!
    expect(cardSaveView(failed)).toEqual({ line: CARD_FAILED_LINE, message: "서버에 연결하지 못했습니다.", button: { label: "다시 저장", disabled: false } })
    expect(CARD_FAILED_LINE).not.toContain("관리자")
  })

  it("저장하는 동안 단추는 눌리지 않고, 성공하면 줄이 바뀌고 단추가 사라진다 · 같은 몸통을 다시 보낸다", async () => {
    expect(cardSaveView({ phase: "saving", message: null }).button).toEqual({ label: "저장하는 중…", disabled: true })
    const save = vi.fn().mockResolvedValue(ok({ status: "written" }))
    const done = await resaveDatasetCard(17, body, save)
    expect(save).toHaveBeenCalledWith(17, body)
    expect(cardSaveView(done)).toEqual({ line: CARD_SAVED_LINE, message: null, button: null })
  })

  it("다시 저장도 실패하면 서비스가 준 문구를 줄 밑에 보이고 단추는 남는다 · 같은 몸통을 두 번 보내도 한 몸통", async () => {
    const save = vi.fn().mockResolvedValueOnce(fail("잠시 뒤 다시 시도해 주세요.")).mockResolvedValueOnce(ok({ status: "written" }))
    const again = await resaveDatasetCard(17, body, save)
    expect(cardSaveView(again)).toMatchObject({ message: "잠시 뒤 다시 시도해 주세요.", button: { disabled: false } })
    await resaveDatasetCard(17, body, save)
    expect(save.mock.calls[0]).toEqual(save.mock.calls[1])
  })
})
