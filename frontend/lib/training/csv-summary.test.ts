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
  HEAD_CAP,
  PREVIEW_ROWS,
  PREVIEW_DESCRIPTION_NO_TABLE,
  PREVIEW_DESCRIPTION_TABLE,
  REASON_HEAD_TOO_LONG,
  previewDialogView,
  readCsvChunks,
  readUpload,
  summarizeCsvChunks,
  summarizeUpload,
  type CsvPreview,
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
      // 카드 0293: 미리보기 = parseCsv(전체) 의 머리줄 + 앞 PREVIEW_ROWS 행(r() 를 더 부르지 않아 기존 무작위 표는 그대로)
      expect(readCsvChunks(split(bytes(text), 3)).preview, text).toEqual(
        { ok: true, columns: parsed.headers, rows: parsed.rows.slice(0, PREVIEW_ROWS) },
      )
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

// 카드 0293 — 미리보기는 올린 파일의 앞 행을 그대로(견본 줄 없음). 자료는 모두 지어낸 열 이름.
const prev = (s: string): CsvPreview => readCsvChunks([bytes(s)]).preview
const shown = (columns: string[], rows: string[][]): CsvPreview => ({ ok: true, columns, rows })

describe("미리보기 — 앞 행 그대로", () => {
  const many = ["c1,c2", ...Array.from({ length: 9 }, (_, i) => `${i},v${i}`)].join("\n") + "\n"
  it("머리줄 + 앞 5행만", () => {
    expect(prev(many)).toEqual(shown(["c1", "c2"], [0, 1, 2, 3, 4].map((i) => [String(i), `v${i}`])))
  })
  it("5행보다 적으면 있는 만큼", () => expect(prev("c1,c2\n1,2\n3,4")).toEqual(shown(["c1", "c2"], [["1", "2"], ["3", "4"]])))
  it("머리줄만 있으면 행 0", () => expect(prev("c1,c2\n")).toEqual(shown(["c1", "c2"], [])))
  it("BOM · CRLF · 따옴표 안 줄바꿈 · 빈 줄", () => {
    expect(prev('\ufeffc1,"c,2"\r\n\r\n"x\r\ny",2\r\n"q""r",4\r\n')).toEqual(
      shown(["c1", "c,2"], [["x\r\ny", "2"], ['q"r', "4"]]),
    )
  })
  it("1 바이트씩 · 7 바이트씩 잘라도 같은 값", () => {
    const b = bytes(many)
    expect(readCsvChunks(split(b, 1)).preview).toEqual(prev(many))
    expect(readCsvChunks(split(b, 7)).preview).toEqual(prev(many))
  })
  it("CP949 바이트는 euc-kr 로 푼다", () => {
    // 머리 「가,나」 · 행 「다,라」 (CP949)
    const cp949 = Uint8Array.from([0xb0, 0xa1, 0x2c, 0xb3, 0xaa, 0x0a, 0xb4, 0xd9, 0x2c, 0xb6, 0xf3, 0x0a])
    expect(readCsvChunks([cp949]).preview).toEqual(shown(["가", "나"], [["다", "라"]]))
  })
  it("UTF-8 한글은 그대로", () => expect(prev("열가,열나\n값1,값2\n")).toEqual(shown(["열가", "열나"], [["값1", "값2"]])))
})

describe("미리보기 — 읽지 못하면 까닭", () => {
  it("요약이 실패하면 같은 까닭(따옴표 · 탭 · 빈 파일)", () => {
    expect(prev('a,b\n"x,1\n2,3\n')).toEqual({ ok: false, reason: REASON_QUOTE })
    expect(prev("a\tb\n1\t2\n")).toEqual({ ok: false, reason: REASON_NOT_COMMA })
    expect(prev("")).toEqual({ ok: false, reason: REASON_EMPTY })
  })
  it("머리줄이 상한보다 길면 표 대신 까닭(열 · 행 수는 센다)", () => {
    const text = "a".repeat(HEAD_CAP + 10) + ",b\n1,2\n"
    const got = readCsvChunks(split(bytes(text), 4096))
    expect(got.summary).toEqual(ok(2, 1))
    expect(got.preview).toEqual({ ok: false, reason: REASON_HEAD_TOO_LONG })
  })
  it("상한 안에 든 행까지만", () => {
    const long = "x".repeat(HEAD_CAP / 2)
    const text = `c1\n${long}\n${long}\n${long}\n`
    const got = readCsvChunks(split(bytes(text), 4096))
    expect(got.summary).toEqual(ok(1, 3))
    expect(got.preview).toEqual(shown(["c1"], [[long]]))
  })
})

describe("파일에서 읽기 — 미리보기", () => {
  it("XLSX 는 요약 · 미리보기 모두 까닭", async () => {
    const got = await readUpload(new File([bytes("a,b\n1,2\n")], "t.xlsx"))
    expect(got).toEqual({ summary: { ok: false, reason: REASON_XLSX }, preview: { ok: false, reason: REASON_XLSX } })
  })
  it("CSV 는 한 번 읽기로 요약 + 미리보기", async () => {
    const got = await readUpload(new File([bytes("c1,c2\n1,2\n3,4\n")], "t.csv"))
    expect(got).toEqual({ summary: ok(2, 2), preview: shown(["c1", "c2"], [["1", "2"], ["3", "4"]]) })
  })
})

describe("미리보기 대화상자 — 머리말이 보이는 것과 맞는다(walk)", () => {
  const table: CsvPreview = { ok: true, columns: ["c1", "c2"], rows: [["1", "2"]] }
  it("표를 그릴 때만 「머리줄과 앞 N개 행」 머리말", () => {
    expect(PREVIEW_DESCRIPTION_TABLE).toContain(`앞 ${PREVIEW_ROWS}개 행`)
    expect(previewDialogView(false, table)).toEqual({ showTable: true, description: PREVIEW_DESCRIPTION_TABLE, note: null })
  })
  it("머리줄만 있으면 표(머리줄)와 까닭을 함께, 머리말은 표 쪽", () => {
    expect(previewDialogView(false, { ok: true, columns: ["c1"], rows: [] })).toEqual({
      showTable: true,
      description: PREVIEW_DESCRIPTION_TABLE,
      note: "올린 파일에 머리줄만 있고 데이터 행이 없습니다",
    })
  })
  it("까닭만 보일 때는 「앞 N개 행」 머리말을 쓰지 않는다", () => {
    const cases: [boolean, CsvPreview | undefined, string][] = [
      [true, undefined, "파일을 읽는 중입니다"],
      [false, undefined, "미리보기를 읽지 못했습니다"],
      [false, { ok: false, reason: REASON_QUOTE }, REASON_QUOTE],
      [false, { ok: true, columns: [], rows: [] }, "올린 파일에 머리줄만 있고 데이터 행이 없습니다"],
    ]
    for (const [reading, preview, note] of cases) {
      const v = previewDialogView(reading, preview)
      expect(v).toEqual({ showTable: false, description: PREVIEW_DESCRIPTION_NO_TABLE, note })
      expect(v.description).not.toContain("행까지")
    }
  })
})
