// registry 0288: 보안 문맥이 아닌 브라우저(crypto.randomUUID 없음)에서도 중복 막이 열쇠가 나온다.
import { afterEach, describe, expect, it, vi } from "vitest"

import { newClientKey } from "@/lib/client-key"

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

// http + 사설 IP 브라우저 흉내: getRandomValues 만 있고 randomUUID 는 없다.
const insecureCrypto = () => ({
  getRandomValues: (a: Uint8Array) => {
    for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256)
    return a
  },
})

afterEach(() => vi.unstubAllGlobals())

describe("newClientKey", () => {
  it("randomUUID 가 없으면 getRandomValues 로 v4 꼴을 만든다", () => {
    vi.stubGlobal("crypto", insecureCrypto())
    expect(newClientKey()).toMatch(V4)
  })

  it("고정 바이트(전부 0 · 전부 255)에서도 버전 · 변형 비트가 맞는다", () => {
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => a.fill(0) })
    expect(newClientKey()).toBe("00000000-0000-4000-8000-000000000000")
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => a.fill(255) })
    expect(newClientKey()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff")
  })

  it("두 번 부르면 다르다", () => {
    vi.stubGlobal("crypto", insecureCrypto())
    expect(newClientKey()).not.toBe(newClientKey())
  })

  it("randomUUID 가 있으면 그것을 쓴다", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "fixed-from-randomUUID" })
    expect(newClientKey()).toBe("fixed-from-randomUUID")
  })

  it("crypto 가 아예 없어도 엔진이 받는 길이(1~200)의 문자열이 나오고 서로 다르다", () => {
    vi.stubGlobal("crypto", undefined)
    const a = newClientKey()
    const b = newClientKey()
    expect(a.length).toBeGreaterThanOrEqual(1)
    expect(a.length).toBeLessThanOrEqual(200)
    expect(a).not.toBe(b)
  })
})
