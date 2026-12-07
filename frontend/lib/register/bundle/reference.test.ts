// 기준 입력 · 답 읽기와 csv → JSON 형 규칙.
import { describe, expect, it } from "vitest"

import { csvValue, parseReference, readReferenceFile, referenceJson, referenceRows, NOT_UTF8, tooLong } from "@/lib/register/bundle/reference"

const ok = (text: string, name = "a.csv") => {
  const r = parseReference(text, name)
  if (!r.ok) throw new Error(r.reason)
  return r.file
}
const reason = (text: string, name = "a.csv") => {
  const r = parseReference(text, name)
  return r.ok ? null : r.reason
}

describe("csv 칸 값", () => {
  it("정수 · 소수 꼴은 숫자, 빈칸은 null, 그 밖은 글", () => {
    expect(["3", "-0", "+5", "007", "2.5", ".5", "1e-3", "", "  ", "N/A", "True", "NaN", "1,000"].map(csvValue)).toEqual(
      [3, -0, 5, 7, 2.5, 0.5, 0.001, null, null, "N/A", "True", "NaN", "1,000"],
    )
  })

  it("BOM · 따옴표 칸을 읽고 열 순서를 지킨다", () => {
    const f = ok('﻿b,a,"c d"\r\n1,"x,y",2\r\n')
    expect(f.columns).toEqual(["b", "a", "c d"])
    expect(referenceRows(f)).toEqual([{ b: 1, a: "x,y", "c d": 2 }])
  })

  it("답의 정답 열은 분류 값의 형을 따른다 — 정수 꼴이면 정수, 아니면 글 그대로", () => {
    const f = ok("label,probability\n1,0.9\n0,0.2\n")
    expect(referenceRows(f, { name: "label", integer: true })).toEqual([{ label: 1, probability: 0.9 }, { label: 0, probability: 0.2 }])
    expect(referenceRows(f, { name: "label", integer: false })[0]).toEqual({ label: "1", probability: 0.9 })
  })
})

describe("열 이름 · 줄", () => {
  it("빈 열 이름 · 겹친 열 이름 · 칸 수가 다른 줄은 읽지 않는다", () => {
    expect(reason("a,,c\n1,2,3\n")).toContain("첫 줄에서 열 이름을 읽지 못했습니다")
    expect(reason("a,a\n1,2\n")).toContain("「a」 이 두 번 있습니다")
    expect(reason("a,b\n1\n")).toContain("칸 수가 머리글(2칸)과 다른 줄")
    expect(reason("")).toContain("첫 줄에서 열 이름을 읽지 못했습니다")
  })

  it("json 은 객체의 목록만 받고 형을 그대로 둔다", () => {
    expect(referenceRows(ok('[{"a":1,"b":"2"}]', "r.json"))).toEqual([{ a: 1, b: "2" }])
    expect(reason('{"a":1}', "r.json")).toContain("줄(객체)의 목록")
    expect(reason("[1,2]", "r.json")).toContain("줄(객체)의 목록")
    expect(reason('[{"a":1},{"b":1}]', "r.json")).toBe("2번째 줄의 열이 첫 줄과 다릅니다")
  })
})

describe("크기 · 글자 꼴", () => {
  it("JSON 으로 64 KiB 를 넘으면 들어가는 앞 줄 수를 알려 준다", () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ temperature: i, pressure: 1.25 }))
    const out = referenceJson(rows)
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(Buffer.byteLength(JSON.stringify(rows.slice(0, out.fits)))).toBeLessThanOrEqual(65_536)
    expect(Buffer.byteLength(JSON.stringify(rows.slice(0, out.fits + 1)))).toBeGreaterThan(65_536)
    expect(tooLong("기준 입력", out.fits)).toBe(`기준 입력이 너무 깁니다(최대 64 KiB) — 앞의 ${out.fits}줄만 주세요`)
  })

  it("UTF-8 이 아니면(엑셀 CP949 저장) 그렇게 말한다", async () => {
    const cp949 = new File([new Uint8Array([0xbf, 0xc2, 0xb5, 0xb5, 0x0a, 0x31])], "a.csv")
    expect(await readReferenceFile(cp949, "기준 입력")).toEqual({ ok: false, reason: NOT_UTF8 })
  })
})
