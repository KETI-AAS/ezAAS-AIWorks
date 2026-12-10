// registry 0295: 보안 문맥이 아닌 브라우저(navigator.clipboard 없음)에서도 글이 복사되고, 안 되면 실패라고 말한다.
import { afterEach, describe, expect, it, vi } from "vitest"

import { copyText, selectTextOf } from "@/lib/copy-text"

type FakeTextarea = {
  value: string
  style: Record<string, string>
  selectionStart: number
  selectionEnd: number
  setAttribute: (k: string, v: string) => void
  focus: () => void
  select: () => void
  setSelectionRange: (a: number, b: number) => void
  remove: () => void
}

// 브라우저 document 흉내. selectWorks=false 면 선택이 비어 있다(초점을 빼앗긴 꼴).
function fakeDocument(opts: { exec?: (cmd: string) => boolean; selectWorks?: boolean } = {}) {
  const attached: FakeTextarea[] = []
  const made: FakeTextarea[] = []
  const prevFocus = { focus: vi.fn() }
  const selectWorks = opts.selectWorks ?? true
  const doc = {
    activeElement: prevFocus,
    body: { appendChild: (el: FakeTextarea) => attached.push(el) },
    createElement: () => {
      let raw = ""
      const ta: FakeTextarea = {
        // 브라우저처럼 CRLF · CR 을 LF 로 바꿔 담는다.
        get value() {
          return raw
        },
        set value(v: string) {
          raw = v.replace(/\r\n?/g, "\n")
        },
        style: {},
        selectionStart: 0,
        selectionEnd: 0,
        setAttribute: () => {},
        focus: () => {},
        select: () => {
          if (selectWorks) ta.selectionEnd = ta.value.length
        },
        setSelectionRange: (a, b) => {
          if (selectWorks) {
            ta.selectionStart = Math.min(a, ta.value.length)
            ta.selectionEnd = Math.min(b, ta.value.length) // 브라우저처럼 값 길이로 자른다
          }
        },
        remove: () => {
          const i = attached.indexOf(ta)
          if (i >= 0) attached.splice(i, 1)
        },
      }
      made.push(ta)
      return ta
    },
    execCommand: vi.fn(opts.exec ?? (() => true)),
  }
  return { doc, attached, made, prevFocus }
}

afterEach(() => vi.unstubAllGlobals())

describe("copyText", () => {
  it("clipboard 가 있으면 그것을 쓰고 대체 길은 타지 않는다", async () => {
    const writeText = vi.fn(async () => {})
    const f = fakeDocument()
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    vi.stubGlobal("document", f.doc)
    expect(await copyText("안녕")).toBe("clipboard")
    expect(writeText).toHaveBeenCalledWith("안녕")
    expect(f.doc.execCommand).not.toHaveBeenCalled()
  })

  it("clipboard 가 없으면 숨긴 textarea 로 복사하고 뒤에 떼고 초점을 돌린다", async () => {
    const f = fakeDocument()
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", f.doc)
    expect(await copyText("받아쓴 글\n둘째 줄")).toBe("fallback")
    expect(f.doc.execCommand).toHaveBeenCalledWith("copy")
    expect(f.made[0].value).toBe("받아쓴 글\n둘째 줄")
    expect(f.attached).toHaveLength(0)
    expect(f.prevFocus.focus).toHaveBeenCalled()
  })

  it("CRLF 글도 대체 길로 복사된다(textarea 가 줄바꿈을 바꿔 길이가 줄어도)", async () => {
    const f = fakeDocument()
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", f.doc)
    expect(await copyText("첫 줄\r\n둘째 줄")).toBe("fallback")
    expect(f.doc.execCommand).toHaveBeenCalledWith("copy")
  })

  it("execCommand 가 false 면 실패라고 말하고 textarea 는 떼어진다", async () => {
    const f = fakeDocument({ exec: () => false })
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", f.doc)
    expect(await copyText("글")).toBe("failed")
    expect(f.attached).toHaveLength(0)
  })

  it("writeText 가 거절되면 대체 길로 복사한다", async () => {
    const f = fakeDocument()
    vi.stubGlobal("navigator", { clipboard: { writeText: async () => Promise.reject(new Error("denied")) } })
    vi.stubGlobal("document", f.doc)
    expect(await copyText("글")).toBe("fallback")
    expect(f.doc.execCommand).toHaveBeenCalledWith("copy")
  })

  it("선택이 비면 execCommand 를 부르지 않고 실패라고 말한다(거짓 성공 막기)", async () => {
    const f = fakeDocument({ selectWorks: false })
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", f.doc)
    expect(await copyText("글")).toBe("failed")
    expect(f.doc.execCommand).not.toHaveBeenCalled()
    expect(f.attached).toHaveLength(0)
  })

  it("execCommand 가 던지면 실패라고 말하고 textarea 는 떼어진다", async () => {
    const f = fakeDocument({
      exec: () => {
        throw new Error("not allowed")
      },
    })
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", f.doc)
    expect(await copyText("글")).toBe("failed")
    expect(f.attached).toHaveLength(0)
  })

  it("clipboard 도 document 도 없으면 실패라고 말한다", async () => {
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("document", undefined)
    expect(await copyText("글")).toBe("failed")
  })
})

describe("selectTextOf", () => {
  it("글 자리를 골라 두고, getSelection 이 없으면 false", () => {
    const selectAllChildren = vi.fn()
    const el = {} as Node
    vi.stubGlobal("window", { getSelection: () => ({ selectAllChildren }) })
    expect(selectTextOf(el)).toBe(true)
    expect(selectAllChildren).toHaveBeenCalledWith(el)
    vi.stubGlobal("window", {})
    expect(selectTextOf(el)).toBe(false)
    expect(selectTextOf(null)).toBe(false)
  })
})
