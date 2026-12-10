// 학습 2단계(견본 길)의 데이터 요약 — 올린 CSV 의 열 수 · 행 수를 흘려 읽으며 센다(카드 0290). React · DOM 없음.
//
// 바이트 단위로 센다(글자로 바꾸지 않는다): 쉼표 · 따옴표 · 줄바꿈은 UTF-8 · CP949 에서 다른 글자의 일부가 되지 않으므로
// 인코딩을 몰라도 같은 값이 나온다. 기억량은 조각 하나 + 상태 몇 개 — 파일 크기와 무관하다.
// 따옴표 규칙은 lib/inference/csv.ts 의 parseCsv 와 똑같다(칸 맨 앞의 따옴표만 열림 · "" · 따옴표 안 줄바꿈 · CRLF · 맨 앞 BOM · 빈 줄 건너뜀).
// 시험(csv-summary.test.ts)이 parseCsv 와 값이 같은지 대조한다.
//
// 카드 0293: 같은 한 번 읽기에서 앞부분(머리줄 + 앞 PREVIEW_ROWS 행)의 바이트만 모아 미리보기를 만든다.
// 스캐너가 레코드가 끝난 바이트 위치를 적어 두므로 따옴표 안 줄바꿈에서 자르지 않는다. 자르는 곳은 CR · LF 뒤라 글자 중간도 아니다.

import { parseCsv } from "@/lib/inference/csv"

export type CsvSummary =
  | { ok: true; columnCount: number; rowCount: number }
  | { ok: false; reason: string }

export const REASON_EMPTY = "파일이 비어 있어 열 · 행 수를 읽지 못했습니다"
export const REASON_UTF16 = "UTF-16 파일은 이 화면에서 읽지 않습니다"
export const REASON_NOT_COMMA = "쉼표로 나뉜 CSV 가 아닌 듯해 열 · 행 수를 읽지 못했습니다"
export const REASON_QUOTE = "따옴표가 닫히지 않아 열 · 행 수를 읽지 못했습니다"
export const REASON_XLSX = "XLSX · XLS 는 이 화면에서 열 · 행 수를 읽지 않습니다"
export const REASON_IO = "파일을 읽지 못했습니다"
export const REASON_HEAD_TOO_LONG = "첫 줄이 너무 길어 미리보기를 읽지 않았습니다"
export const REASON_DECODE = "글자 인코딩을 알 수 없어 미리보기를 읽지 못했습니다"

/** 미리보기에 보이는 데이터 행 수(머리줄 제외) */
export const PREVIEW_ROWS = 5
/** 미리보기를 위해 모으는 앞부분 바이트의 상한 */
export const HEAD_CAP = 256 * 1024
const HEAD_RECORDS = 1 + PREVIEW_ROWS

/** 올린 파일의 머리줄 + 앞 행들(읽은 그대로). 읽지 못했으면 까닭. */
export type CsvPreview = { ok: true; columns: string[]; rows: string[][] } | { ok: false; reason: string }

export type UploadRead = { summary: CsvSummary; preview: CsvPreview }

/** 미리보기 대화상자 머리말 — 표를 그릴 때 */
export const PREVIEW_DESCRIPTION_TABLE = `올린 파일의 머리줄과 앞 ${PREVIEW_ROWS}개 행까지를 그대로 표시합니다.`
/** 미리보기 대화상자 머리말 — 표 없이 까닭만 보일 때(읽는 중 · 읽지 못함 · 머리줄 없음) */
export const PREVIEW_DESCRIPTION_NO_TABLE = "지금은 표 대신 그 까닭을 표시합니다."

export type PreviewDialogView = { showTable: boolean; description: string; note: string | null }

/**
 * 미리보기 대화상자에 무엇을 보일지(카드 0293 · walk). 머리말은 표를 그릴 때만 「머리줄과 앞 N개 행」 이고,
 * 까닭만 보일 때는 그 말과 어긋나지 않게 바꾼다. 견본 줄을 대신 보이지 않는다. 순수 함수.
 */
export function previewDialogView(reading: boolean, preview: CsvPreview | undefined): PreviewDialogView {
  const showTable = preview?.ok === true && preview.columns.length > 0
  const note = reading
    ? "파일을 읽는 중입니다"
    : !preview
      ? "미리보기를 읽지 못했습니다"
      : !preview.ok
        ? preview.reason
        : preview.rows.length === 0
          ? "올린 파일에 머리줄만 있고 데이터 행이 없습니다"
          : null
  return { showTable, description: showTable ? PREVIEW_DESCRIPTION_TABLE : PREVIEW_DESCRIPTION_NO_TABLE, note }
}

const QUOTE = 0x22
const COMMA = 0x2c
const CR = 0x0d
const LF = 0x0a
const TAB = 0x09
const SEMI = 0x3b

// 빈 줄 판정(parseCsv 의 trim() 이 비우는 글자). 칸이 이 글자뿐이면 그 줄은 빈 줄이다.
const isSpace = (b: number) => b === 0x20 || b === TAB || b === 0x0b || b === 0x0c || b === LF || b === CR

export class CsvScanner {
  private lead: number[] = [] // 맨 앞 세 바이트(BOM · UTF-16 표지 판정용)
  private leadDone = false
  private utf16 = false

  private inQuote = false
  private quotePending = false // 따옴표 안에서 따옴표를 하나 봤고, 다음 바이트로 "" 인지 닫힘인지 정한다
  private afterQuote = false
  private skipLF = false // 바로 앞이 CR 이었으면 LF 하나를 건너뛴다
  private cellEmpty = true
  private cellBlank = true
  private cellIdx = 0 // 지금 줄에서 지난 쉼표 수

  private records = 0 // 빈 줄이 아닌 줄(머리 포함)
  private headerCols = 0
  private sawTab = false
  private sawSemi = false
  private headerOtherDelimiter = false

  private base = 0 // 지금 scan 하는 조각의 첫 바이트가 파일에서 몇 번째 바이트인가
  /** 머리줄부터 HEAD_RECORDS 개 레코드가 끝난 바이트 위치(그 위치 앞까지가 그 레코드) */
  readonly headEnds: number[] = []

  push(chunk: Uint8Array): void {
    let start = 0
    if (!this.leadDone) {
      while (start < chunk.length && this.lead.length < 3) this.lead.push(chunk[start++])
      if (this.lead.length < 3) return
      this.startBody()
    }
    this.scan(chunk, start)
  }

  private startBody(): void {
    this.leadDone = true
    const l = this.lead
    if ((l[0] === 0xff && l[1] === 0xfe) || (l[0] === 0xfe && l[1] === 0xff)) {
      this.utf16 = true
      return
    }
    if (l[0] === 0xef && l[1] === 0xbb && l[2] === 0xbf) this.base = 3
    else if (l.length) this.scan(Uint8Array.from(l), 0)
  }

  private endRow(end: number): void {
    if (this.cellIdx === 0 && this.cellBlank) {
      if (this.records === 0) {
        this.sawTab = false
        this.sawSemi = false
      }
    } else {
      this.records++
      if (this.records <= HEAD_RECORDS) this.headEnds.push(end)
      if (this.records === 1) {
        this.headerCols = this.cellIdx + 1
        this.headerOtherDelimiter = this.sawTab || this.sawSemi
      }
    }
    this.cellIdx = 0
    this.cellEmpty = true
    this.cellBlank = true
    this.afterQuote = false
  }

  private scan(chunk: Uint8Array, from: number): void {
    if (this.utf16) return
    for (let i = from; i < chunk.length; i++) {
      const b = chunk[i]
      if (this.quotePending) {
        this.quotePending = false
        if (b === QUOTE) {
          this.cellEmpty = false
          this.cellBlank = false
          continue
        }
        this.inQuote = false
        this.afterQuote = true
      } else if (this.skipLF) {
        this.skipLF = false
        if (b === LF) continue
      }
      if (this.inQuote) {
        if (b === QUOTE) {
          this.quotePending = true
        } else {
          this.cellEmpty = false
          if (!isSpace(b)) this.cellBlank = false
        }
        continue
      }
      if (b === QUOTE && this.cellEmpty && !this.afterQuote) {
        this.inQuote = true
      } else if (b === COMMA) {
        this.cellIdx++
        this.cellEmpty = true
        this.cellBlank = true
        this.afterQuote = false
      } else if (b === CR) {
        this.endRow(this.base + (i - from) + 1)
        this.skipLF = true
      } else if (b === LF) {
        this.endRow(this.base + (i - from) + 1)
      } else {
        if (this.records === 0) {
          if (b === TAB) this.sawTab = true
          else if (b === SEMI) this.sawSemi = true
        }
        this.cellEmpty = false
        if (!isSpace(b)) this.cellBlank = false
      }
    }
    this.base += chunk.length - from
  }

  finish(): CsvSummary {
    if (!this.leadDone) this.startBody() // 세 바이트가 못 되는 파일
    if (this.utf16) return { ok: false, reason: REASON_UTF16 }
    if (this.quotePending) {
      this.quotePending = false
      this.inQuote = false
      this.afterQuote = true
    }
    if (this.inQuote) return { ok: false, reason: REASON_QUOTE }
    if (!this.cellEmpty || this.cellIdx > 0) this.endRow(this.base)
    if (this.records === 0) return { ok: false, reason: REASON_EMPTY }
    if (this.headerCols === 1 && this.headerOtherDelimiter) return { ok: false, reason: REASON_NOT_COMMA }
    return { ok: true, columnCount: this.headerCols, rowCount: this.records - 1 }
  }
}

/** 이미 메모리에 있는 바이트 조각들을 센다(시험 · 작은 파일). */
export function summarizeCsvChunks(chunks: Iterable<Uint8Array>): CsvSummary {
  const scanner = new CsvScanner()
  for (const c of chunks) scanner.push(c)
  return scanner.finish()
}

/** 앞부분 바이트를 상한까지 모은다. 스캐너가 HEAD_RECORDS 개 레코드 끝을 적고 그만큼 모였으면 더 모으지 않는다. */
class HeadCollector {
  private parts: Uint8Array[] = []
  private size = 0
  constructor(private scanner: CsvScanner) {}

  add(chunk: Uint8Array): void {
    if (this.full()) return
    const take = chunk.subarray(0, HEAD_CAP - this.size)
    if (take.length) {
      this.parts.push(take.slice())
      this.size += take.length
    }
  }

  private full(): boolean {
    const ends = this.scanner.headEnds
    return this.size >= HEAD_CAP || (ends.length >= HEAD_RECORDS && this.size >= ends[HEAD_RECORDS - 1])
  }

  preview(summary: CsvSummary): CsvPreview {
    if (!summary.ok) return { ok: false, reason: summary.reason }
    const ends = this.scanner.headEnds.filter((e) => e <= this.size)
    if (ends.length === 0) return { ok: false, reason: REASON_HEAD_TOO_LONG }
    const cut = ends[ends.length - 1]
    const head = new Uint8Array(cut)
    let at = 0
    for (const p of this.parts) {
      if (at >= cut) break
      const n = Math.min(p.length, cut - at)
      head.set(p.subarray(0, n), at)
      at += n
    }
    const text = decodeHead(head)
    if (text === null) return { ok: false, reason: REASON_DECODE }
    const parsed = parseCsv(text)
    return { ok: true, columns: parsed.headers, rows: parsed.rows.slice(0, PREVIEW_ROWS) }
  }
}

/** UTF-8 로 풀고, 안 되면 CP949(euc-kr) 로. 둘 다 안 되면 null. 맨 앞 BOM 은 TextDecoder 가 떼어 낸다. */
function decodeHead(head: Uint8Array): string | null {
  for (const label of ["utf-8", "euc-kr"]) {
    try {
      return new TextDecoder(label, { fatal: true }).decode(head)
    } catch {
      // 다음 인코딩
    }
  }
  return null
}

/** 이미 메모리에 있는 바이트 조각들 → 열 · 행 수 + 미리보기(시험 · 작은 파일). */
export function readCsvChunks(chunks: Iterable<Uint8Array>): UploadRead {
  const scanner = new CsvScanner()
  const head = new HeadCollector(scanner)
  for (const c of chunks) {
    head.add(c)
    scanner.push(c)
  }
  const summary = scanner.finish()
  return { summary, preview: head.preview(summary) }
}

const YIELD_MS = 30

export type ReadableBlob = { name: string; stream(): ReadableStream<Uint8Array> }

/**
 * 올린 파일 → 열 수 · 행 수. CSV 만 센다. 파일 전체를 메모리에 올리지 않고 조각으로 읽는다.
 * signal 이 서면 읽기를 멈추고 reason=REASON_IO 를 돌려준다(부르는 쪽이 낡은 결과로 버린다).
 */
export async function summarizeUpload(file: ReadableBlob, signal?: AbortSignal): Promise<CsvSummary> {
  return (await readUpload(file, signal)).summary
}

/** 올린 파일 → 열 수 · 행 수 + 미리보기(머리줄 + 앞 행). 한 번만 흘려 읽는다. 읽지 못하면 둘 다 까닭. */
export async function readUpload(file: ReadableBlob, signal?: AbortSignal): Promise<UploadRead> {
  const fail = (reason: string): UploadRead => ({ summary: { ok: false, reason }, preview: { ok: false, reason } })
  const lower = file.name.toLowerCase()
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return fail(REASON_XLSX)
  const scanner = new CsvScanner()
  const head = new HeadCollector(scanner)
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  try {
    reader = file.stream().getReader()
    let last = Date.now()
    for (;;) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {})
        return fail(REASON_IO)
      }
      const { done, value } = await reader.read()
      if (done) break
      head.add(value)
      scanner.push(value)
      // 큰 파일에서 화면이 얼지 않게 가끔 이벤트 루프를 놓아 준다
      if (Date.now() - last > YIELD_MS) {
        await new Promise((r) => setTimeout(r, 0))
        last = Date.now()
      }
    }
    const summary = scanner.finish()
    return { summary, preview: head.preview(summary) }
  } catch {
    return fail(REASON_IO)
  } finally {
    reader?.releaseLock()
  }
}
