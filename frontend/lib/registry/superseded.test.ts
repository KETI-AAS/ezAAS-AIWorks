// registry 0289: 대신된 판 안내 — 응답 꼴 읽기 · 읽기 길 결과(404 · 연결 실패) · 안내 글. 화면 그리기는 보지 않는다(walk 가 3400 에서 옛 주소를 연다).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { parseSupersededBy } from "./catalog-parse"
import { getSupersededBy } from "./catalog"
import { supersededNotice } from "./superseded"

describe("대신된 판 응답 읽기", () => {
  it("양의 정수 superseded_by 만 새 판 번호로 읽고 꼴이 다르면 null 이다", () => {
    expect(parseSupersededBy({ superseded_by: 90 })).toBe(90)
    for (const bad of [null, {}, { superseded_by: "90" }, { superseded_by: 0 }, { superseded_by: -3 }, { superseded_by: 1.5 }, [90]]) {
      expect(parseSupersededBy(bad)).toBeNull()
    }
  })
})

describe("대신된 판 읽기 길", () => {
  const original = process.env.REGISTRY_ENGINE_URL
  beforeEach(() => {
    process.env.REGISTRY_ENGINE_URL = "http://registry.test"
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    if (original === undefined) delete process.env.REGISTRY_ENGINE_URL
    else process.env.REGISTRY_ENGINE_URL = original
  })
  const reply = (status: number, body: unknown) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })))

  it("200 은 새 판 번호 · 404 는 not_found · 꼴이 틀리면 error · 연결 실패는 unreachable 이고 주소는 /superseded 이다", async () => {
    reply(200, { superseded_by: 90 })
    expect(await getSupersededBy(5)).toEqual({ kind: "ok", data: 90 })
    expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("http://registry.test/catalog/models/5/superseded")
    reply(404, { error: { code: "registration.not_found", message: "x" } })
    expect(await getSupersededBy(5)).toEqual({ kind: "not_found" })
    reply(200, { superseded_by: "x" })
    expect((await getSupersededBy(5)).kind).toBe("error")
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down") }))
    expect(await getSupersededBy(5)).toEqual({ kind: "unreachable" })
  })
})

describe("대신된 판 안내 글", () => {
  it("옛 판 번호와 새 판 주소를 싣고 「~습니다」 꼴이며 숫자 뒤에 조사를 붙이지 않는다", () => {
    const n = supersededNotice(5, 90)
    expect(n.title).toBe("이 버전(reg-5)은 새 버전으로 바뀌었습니다.")
    expect(n.href).toBe("/models/reg-90")
    expect(n.linkText).toBe("새 버전 reg-90 보기")
    expect(n.newEntryId).toBe("reg-90")
  })
})
