import { expect, test } from "vitest"

import type { InputField } from "./contract"
import { checkFileFormat, filePlan } from "./file-input"

const field = (name: string, dtype: string, required = true, fileFormats?: string[]): InputField => ({ name, dtype, required, fileFormats })

test("확장자가 목록에 있고 MIME 이 맞으면 통과, 목록 밖이면 이유를 준다", () => {
  const f = field("image", "image", true, ["jpg", "png"])
  expect(checkFileFormat(f, { name: "a.PNG", type: "image/png" })).toEqual({ ok: true })
  expect(checkFileFormat(f, { name: "a.jpeg", type: "" })).toMatchObject({ ok: false })
  const bad = checkFileFormat(f, { name: "a.gif", type: "image/gif" })
  expect(bad.ok).toBe(false)
  if (!bad.ok) expect(bad.message).toContain("jpg, png")
})

test("이름은 .png 인데 실제 종류가 다르면 막고, MIME 으로 적힌 형식도 받는다", () => {
  const f = field("image", "image", true, ["png"])
  expect(checkFileFormat(f, { name: "a.png", type: "application/pdf" })).toMatchObject({ ok: false })
  expect(checkFileFormat(field("a", "audio", true, ["audio/wav"]), { name: "x.wav", type: "audio/x-wav" })).toEqual({ ok: true })
})

test("파일 칸이 정확히 하나이고 다른 필수 칸이 없을 때만 보낼 수 있다", () => {
  const img = field("image", "image", true, ["png"])
  expect(filePlan([field("x", "float")])).toEqual({ kind: "none" })
  expect(filePlan([img])).toMatchObject({ kind: "single", others: [] })
  expect(filePlan([img, field("note", "string", false)])).toMatchObject({ kind: "single", others: ["note"] })
  expect(filePlan([img, field("t", "float", true)]).kind).toBe("blocked")
  expect(filePlan([img, field("b", "audio", true, ["wav"])]).kind).toBe("blocked")
})
