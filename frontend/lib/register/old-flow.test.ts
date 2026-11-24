import { describe, expect, it } from "vitest"

import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import { NOT_HUB_REASON, registerGate, SAMPLE_REASON, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"

const ok = { source: "hub" as const, hubKey: "501", assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", title: "모델", task: "Classification" }

describe("옛 등록 「등록」 켜는 조건", () => {
  it("허브 키가 있고 .zip 유형 · .zip 파일 · 제목 · Task 가 있으면 켠다", () => {
    expect(registerGate(ok)).toEqual({ ok: true })
    for (const t of ZIP_ASSET_TYPES) expect(registerGate({ ...ok, assetType: t }).ok, t).toBe(true)
  })

  it("견본이면 켜지 않고 까닭을 말한다(허브 키가 있어도 같다)", () => {
    expect(SAMPLE_REASON).toBe("견본은 등록할 수 없음 — Hub 목록에서 AAS 를 고르세요.")
    expect(registerGate({ ...ok, source: "sample" })).toEqual({ ok: false, reason: SAMPLE_REASON })
  })

  it("허브가 아닌 길은 켜지 않고 Hub 목록에서 고르라고 말한다", () => {
    expect(NOT_HUB_REASON).toBe("Hub 목록에서 AAS 를 골라야 등록할 수 있습니다.")
    expect(registerGate({ ...ok, source: null })).toEqual({ ok: false, reason: NOT_HUB_REASON })
  })

  it("허브인데 키가 없거나 비면 같은 글로 막고, 503 전용 글(HUB_REGISTER_REASON)은 쓰지 않는다", () => {
    expect(registerGate({ ...ok, hubKey: null })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(registerGate({ ...ok, hubKey: "" })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(registerGate({ ...ok, hubKey: undefined })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(NOT_HUB_REASON).not.toBe(HUB_REGISTER_REASON)
  })

  it(".zip 을 못 받는 유형은 켜지 않고 유형 이름을 까닭에 적는다", () => {
    const g = registerGate({ ...ok, assetType: "weights", assetLabel: "가중치" })
    expect(g.ok).toBe(false)
    expect(g.ok === false && g.reason).toContain("가중치")
  })

  it(".zip 이 아닌 파일 · 빈 제목 · 빈 Task 는 켜지 않는다", () => {
    expect(registerGate({ ...ok, fileName: null }).ok).toBe(false)
    expect(registerGate({ ...ok, fileName: "m.tar" }).ok).toBe(false)
    expect(registerGate({ ...ok, title: "  " }).ok).toBe(false)
    expect(registerGate({ ...ok, task: "" }).ok).toBe(false)
  })

  it("허브 인스턴스 키만 요청 몸통에 간다(AASX sha256 은 없다)", () => {
    const bundle = new File(["x"], "m.zip")
    const body = toRegisterInput({ hubInstanceKey: "501", title: "이름", task: "Classification", pythonVersion: "3.12", bundle })
    expect(body).toEqual({ hubInstanceKey: "501", modelName: "이름", taskType: "Classification", pythonVersion: "3.12", bundle })
    expect(body).not.toHaveProperty("aasxSha256")
  })
})
