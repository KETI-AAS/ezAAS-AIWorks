// 카드 0290 — 학습 2단계(견본 길) 데이터 요약이 올린 파일의 열 수 · 행 수를 정확히 세는지. 자료는 모두 코드에서 만든 가짜 표.
import { describe, expect, it } from "vitest"

import { parseCsv } from "@/lib/inference/csv"

import {
  CsvScanner,
  REASON_EMPTY,
  REASON_NOT_COMMA,
  REASON_QUOTE,
  REASON_UTF16,
  REASON_XLSX,
  summarizeCsvChunks,
  summarizeUpload,
  type CsvSummary,
} from "./csv-summary"

const enc = new TextEncoder()
const bytes = (s: string) => enc.encode(s)

/** 같은 바이트를 n 바이트씩 잘라 넣는다. */
function split(b: Uint8Array, n: number): Uint8Array[] {
  const out: Uint8Array[] = []
  for (let i = 0; i < b.length; i += n) out.push(b.slice(i, i + n))
  return out
}

const sum = (s: string): CsvSummary => summarizeCsvChunks([bytes(s)])
const ok = (columnCount: number, rowCount: number): CsvSummary => ({ ok: true, columnCount, rowCount })

describe("기본", () => {
  it("머리 + 행 · 마지막 줄바꿈 있음", () => {
    expect(sum("a,b,c\n1,2,3\n4,5,6\n")).toEqual(ok(3, 2))
  })
  it("마지막 줄바꿈 없음", () => {
    expect(sum("a,b,c\n1,2,3\n4,5,6")).toEqual(ok(3, 2))
  })
  it("CRLF · 맨 앞 BOM", () => {
    expect(sum("﻿a,b\r\n1,2\r\n3,4\r\n")).toEqual(ok(2, 2))
  })
  it("빈 줄은 건너뛴다(머리 앞 · 가운데 · 끝)", () => {
    expect(sum("\n\na,b\n\n1,2\n  \n3,4\n\n\n")).toEqual(ok(2, 2))
  })
  it("머리만 있으면 행 0", () => {
    expect(sum("a,b,c\n")).toEqual(ok(3, 0))
  })
})

describe("따옴표", () => {
  it("머리 칸 안 쉼표는 한 칸", () => {
    expect(sum('"a,x",b\n1,2\n')).toEqual(ok(2, 1))
  })
  it("칸 안 줄바꿈은 한 행", () => {
    expect(sum('a,b\n"x\ny",2\n"p\r\nq",4\n')).toEqual(ok(2, 2))
  })
  it('"" 는 따옴표 글자 하나', () => {
    expect(sum('a,b\n"he said ""hi""",2\n')).toEqual(ok(2, 1))
  })
})

describe("조각 경계 — 어디서 잘려도 같은 값", () => {
  const text = '﻿col_a,"col,b",col_c\r\n1,"x\r\ny",3\r\n\r\n"q""r",5,6\r\n7,8,9'
  const whole = summarizeCsvChunks([bytes(text)])
  it("통째 값", () => expect(whole).toEqual(ok(3, 3)))
  it("1 바이트씩", () => expect(summarizeCsvChunks(split(bytes(text), 1))).toEqual(whole))
  it("7 바이트씩", () => expect(summarizeCsvChunks(split(bytes(text), 7))).toEqual(whole))
})

describe("인코딩을 몰라도 같은 값", () => {
  it("CP949 바이트(0xB0 0xA1 따위)가 든 줄", () => {
    const head = bytes("a,b\n")
    const cp949Row = Uint8Array.from([0xb0, 0xa1, 0x2c, 0xb3, 0xaa, 0x0a, 0xb4, 0xd9, 0x2c, 0xb6, 0xf3])
    const all = new Uint8Array(head.length + cp949Row.length)
    all.set(head)
    all.set(cp949Row, head.length)
    expect(summarizeCsvChunks([all])).toEqual(ok(2, 2))
  })
})

describe("읽지 못할 때는 숫자 대신 까닭", () => {
  it("빈 파일", () => expect(sum("")).toEqual({ ok: false, reason: REASON_EMPTY }))
  it("빈 줄뿐인 파일", () => expect(sum("\n  \n\n")).toEqual({ ok: false, reason: REASON_EMPTY }))
  it("UTF-16 표지", () => {
    expect(summarizeCsvChunks([Uint8Array.from([0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00])])).toEqual({ ok: false, reason: REASON_UTF16 })
  })
  it("탭 구분", () => expect(sum("a\tb\tc\n1\t2\t3\n")).toEqual({ ok: false, reason: REASON_NOT_COMMA }))
  it("세미콜론 구분", () => expect(sum("a;b;c\n1;2;3\n")).toEqual({ ok: false, reason: REASON_NOT_COMMA }))
  it("따옴표가 닫히지 않은 채 끝남", () => expect(sum('a,b\n"x,1\n2,3\n')).toEqual({ ok: false, reason: REASON_QUOTE }))
})

describe("parseCsv 와 같은 값", () => {
  // 따옴표 · 빈 칸 · 쉼표 · 줄바꿈이 섞인 무작위 표(고정 씨앗)
  function rng(seed: number) {
    let s = seed
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 2 ** 32
    }
  }
  function cell(r: () => number): string {
    const pick = Math.floor(r() * 9)
    if (pick === 0) return ""
    if (pick === 1) return '"a,b"'
    if (pick === 2) return '"line1\nline2"'
    if (pick === 3) return '"q""q"'
    if (pick === 4) return "  "
    if (pick === 5) return "한글값"
    return String(Math.floor(r() * 1000))
  }
  it("무작위 표 200개에서 열 수 · 행 수가 같다", () => {
    const r = rng(20261209)
    for (let t = 0; t < 200; t++) {
      const cols = 1 + Math.floor(r() * 6)
      const rows = Math.floor(r() * 12)
      const eol = r() < 0.5 ? "\n" : "\r\n"
      const lines: string[] = []
      lines.push(Array.from({ length: cols }, (_, i) => `h${i}`).join(","))
      for (let i = 0; i < rows; i++) {
        if (r() < 0.1) lines.push("")
        lines.push(Array.from({ length: cols }, () => cell(r)).join(","))
      }
      const text = lines.join(eol) + (r() < 0.5 ? eol : "")
      const parsed = parseCsv(text)
      const expected = ok(parsed.headers.length, parsed.rows.length)
      expect(summarizeCsvChunks(split(bytes(text), 1 + Math.floor(r() * 20))), text).toEqual(expected)
    }
  })
})

describe("파일에서 읽기", () => {
  it("XLSX · XLS 는 모름(읽지 않는다)", async () => {
    for (const name of ["a.xlsx", "A.XLS"]) {
      expect(await summarizeUpload(new File([bytes("a,b\n1,2\n")], name))).toEqual({ ok: false, reason: REASON_XLSX })
    }
  })
  it("CSV 파일을 조각으로 읽는다", async () => {
    expect(await summarizeUpload(new File([bytes("a,b,c\n1,2,3\n4,5,6\n")], "t.csv"))).toEqual(ok(3, 2))
  })
  it("이미 멈추라는 신호가 서 있으면 읽지 않는다", async () => {
    const ac = new AbortController()
    ac.abort()
    expect((await summarizeUpload(new File([bytes("a,b\n1,2\n")], "t.csv"), ac.signal)).ok).toBe(false)
  })
  it("약 10 MB · 20만 줄이 1 초 안에 끝난다", async () => {
    const line = "2024-05-28 09:12:04,5.2,62.4,3.12,1492,8.4,NORMAL,abcdefghij\n" // 약 60 바이트
    const rows = 200_000
    const body = line.repeat(rows)
    const file = new File(["c1,c2,c3,c4,c5,c6,c7,c8\n", body], "big.csv")
    const t0 = performance.now()
    const got = await summarizeUpload(file)
    const ms = performance.now() - t0
    console.log(`[0290] ${(file.size / 1e6).toFixed(1)} MB ${rows} 줄 → ${ms.toFixed(0)} ms`)
    expect(got).toEqual(ok(8, rows))
    expect(ms).toBeLessThan(1000)
  })
})

describe("스캐너 직접", () => {
  it("세 바이트도 안 되는 파일도 끝낼 수 있다", () => {
    const s = new CsvScanner()
    s.push(bytes("a,"))
    expect(s.finish()).toEqual(ok(2, 0))
  })
})
