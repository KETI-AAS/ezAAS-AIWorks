import { afterEach, expect, test, vi } from "vitest"

import { DELETE } from "./[versionId]/route"

afterEach(() => vi.unstubAllGlobals())

test("삭제 중계는 지문만 넘기는 DELETE 이고 번호가 아니면 부르지 않는다", async () => {
  const send = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true }))
  vi.stubGlobal("fetch", send)
  const call = (versionId: string) =>
    DELETE(new Request(`http://web/api/admin/pairs/${versionId}?fingerprint=abc&extra=1`, { method: "DELETE" }), { params: Promise.resolve({ versionId }) })
  expect((await call("7")).status).toBe(200)
  expect(send.mock.calls[0][0]).toMatch(/\/admin\/pairs\/7\?fingerprint=abc$/)
  expect(send.mock.calls[0][1]?.method).toBe("DELETE")
  expect((await call("7x")).status).toBe(404)
  expect(send).toHaveBeenCalledTimes(1)
})
