import { describe, expect, it } from "vitest"

import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import { registerGate, SAMPLE_REASON, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"

const ok = { source: "aasx" as const, aasxSha256: "x".repeat(64), assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", title: "모델", task: "Classification" }

describe("옛 등록 「등록」 켜는 조건", () => {
  it("AASX 를 올렸고 .zip 유형 · .zip 파일 · 제목 · Task 가 있으면 켠다", () => {
    expect(registerGate(ok)).toEqual({ ok: true })
    for (const t of ZIP_ASSET_TYPES) expect(registerGate({ ...ok, assetType: t }).ok, t).toBe(true)
  })

  it("견본이면 켜지 않고 까닭을 말한다", () => {
    expect(registerGate({ ...ok, source: "sample" })).toEqual({ ok: false, reason: SAMPLE_REASON })
  })

  it("허브 인스턴스면 켜지 않고 「Hub AASX 받기 연결 전」 까닭을 말한다(AASX 가 있어도 같다)", () => {
    const g = registerGate({ ...ok, source: "hub", aasxSha256: null })
    expect(g).toEqual({ ok: false, reason: HUB_REGISTER_REASON })
    expect(registerGate({ ...ok, source: "hub" })).toEqual({ ok: false, reason: HUB_REGISTER_REASON })
  })

  it("AASX 가 없으면 켜지 않는다", () => {
    expect(registerGate({ ...ok, source: null }).ok).toBe(false)
    expect(registerGate({ ...ok, aasxSha256: null }).ok).toBe(false)
  })

  it(".zip 을 못 받는 유형은 켜지 않고 유형 이름을 까닭에 적는다", () => {
    const g = registerGate({ ...ok, assetType: "weights", assetLabel: "가중치" })
    expect(g.ok).toBe(false)
    expect(g.ok === false && g.reason).toContain("가중치")
  })

  it(".zip 이 아닌 파일 · 빈 제목 · 빈 Task 는 켜지 않는다", () => {
    expect(registerGate({ ...ok, fileName: "m.tar" }).ok).toBe(false)
    expect(registerGate({ ...ok, title: "  " }).ok).toBe(false)
    expect(registerGate({ ...ok, task: "" }).ok).toBe(false)
  })

  it("옛 칸 값이 진짜 요청 몸통의 자리로 간다", () => {
    const bundle = new File(["x"], "m.zip")
    expect(toRegisterInput({ aasxSha256: "h", title: "이름", task: "Classification", pythonVersion: "3.12", bundle })).toEqual({
      aasxSha256: "h",
      modelName: "이름",
      taskType: "Classification",
      pythonVersion: "3.12",
      bundle,
    })
  })
})
