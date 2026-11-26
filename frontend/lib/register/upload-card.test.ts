import { describe, expect, it } from "vitest"

import { EMPTY_TITLE, extensionOf, fileProblem, uploadView } from "@/lib/register/upload-card"

const zip = { name: "model.zip", size: 1_310_000 }

describe("올리기 카드 상태 넷", () => {
  it("빈 칸: 파일이 없으면 안내 글만 있다", () => {
    expect(uploadView({ file: null, problem: null, sending: false, serviceError: null })).toEqual({ status: "empty", title: EMPTY_TITLE, detail: null, message: null })
  })

  it("빈 칸: 보내는 중이나 오류 글이 있어도 파일이 없으면 빈 칸이다", () => {
    expect(uploadView({ file: null, problem: "x", sending: true, serviceError: "y" }).status).toBe("empty")
  })

  it("고름: 이름 · 크기가 보인다", () => {
    expect(uploadView({ file: zip, problem: null, sending: false, serviceError: null })).toEqual({
      status: "picked",
      title: "model.zip",
      detail: "1.31 MB · 골랐습니다",
      message: null,
    })
  })

  it("보내는 중: 등록 요청이 도는 동안만(진행률 숫자는 없다)", () => {
    const v = uploadView({ file: zip, problem: null, sending: true, serviceError: null })
    expect(v).toEqual({ status: "sending", title: "model.zip", detail: "1.31 MB · 보내는 중", message: null })
    expect(JSON.stringify(v)).not.toMatch(/%|\d+\s*\/\s*\d+/)
  })

  it("오류: 칸 규칙을 어긴 까닭", () => {
    const v = uploadView({ file: { name: "m.tar", size: 5 }, problem: "형식 까닭", sending: false, serviceError: null })
    expect(v).toEqual({ status: "error", title: "m.tar", detail: "5 B", message: "형식 까닭" })
  })

  it("오류: 서비스가 거절한 글은 서비스가 준 말 그대로", () => {
    const v = uploadView({ file: zip, problem: null, sending: false, serviceError: "모델 묶음이 올바르지 않습니다." })
    expect(v).toMatchObject({ status: "error", message: "모델 묶음이 올바르지 않습니다.", detail: "1.31 MB · 보내지 못했습니다" })
  })

  it("우선순위: 보내는 중 > 서비스 오류 > 칸 규칙 오류 > 고름", () => {
    const base = { file: zip, problem: "p", serviceError: "s" }
    expect(uploadView({ ...base, sending: true }).status).toBe("sending")
    expect(uploadView({ ...base, sending: false }).message).toBe("s")
    expect(uploadView({ file: zip, problem: "p", serviceError: null, sending: false }).message).toBe("p")
  })
})

describe("칸 규칙(확장자 · 크기 상한)", () => {
  it("확장자는 소문자로 비교하고 점이 없으면 빈 글이다", () => {
    expect(extensionOf("A.ZIP")).toBe(".zip")
    expect(extensionOf("noext")).toBe("")
    expect(extensionOf("a.tar.gz")).toBe(".gz")
  })

  it("받는 형식 밖이면 까닭에 받는 형식을 적는다", () => {
    const p = fileProblem({ name: "m.pt", size: 10 }, { accept: ".zip,.tar" })
    expect(p).toContain("m.pt")
    expect(p).toContain(".zip, .tar")
  })

  it("받는 형식 안이면 null", () => {
    expect(fileProblem({ name: "m.ZIP", size: 10 }, { accept: ".zip,.tar" })).toBeNull()
    expect(fileProblem({ name: "any.bin", size: 10 }, {})).toBeNull()
  })

  it("onlyExt 가 있으면 그 확장자만 — 받는 형식 안이어도 .tar 는 막는다", () => {
    expect(fileProblem({ name: "m.tar", size: 10 }, { accept: ".zip,.tar", onlyExt: ".zip" })).toContain(".zip 만")
    expect(fileProblem({ name: "m.zip", size: 10 }, { accept: ".zip,.tar", onlyExt: ".zip" })).toBeNull()
  })

  it("크기 상한은 줄 때만 따진다(화면이 상한을 지어내지 않는다)", () => {
    expect(fileProblem({ name: "m.zip", size: 5_000_000_000 }, { accept: ".zip" })).toBeNull()
    expect(fileProblem({ name: "m.zip", size: 2_000_000 }, { accept: ".zip", maxBytes: 1_000_000 })).toContain("1.00 MB")
    expect(fileProblem({ name: "m.zip", size: 1_000_000 }, { accept: ".zip", maxBytes: 1_000_000 })).toBeNull()
  })
})
