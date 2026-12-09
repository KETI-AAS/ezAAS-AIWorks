// 학습 2단계(견본 길)의 데이터 요약 — 올린 CSV 의 열 수 · 행 수를 흘려 읽으며 센다(카드 0290). React · DOM 없음.
//
// 바이트 단위로 센다(글자로 바꾸지 않는다): 쉼표 · 따옴표 · 줄바꿈은 UTF-8 · CP949 에서 다른 글자의 일부가 되지 않으므로
// 인코딩을 몰라도 같은 값이 나온다. 기억량은 조각 하나 + 상태 몇 개 — 파일 크기와 무관하다.
// 따옴표 규칙은 lib/inference/csv.ts 의 parseCsv 와 똑같다(칸 맨 앞의 따옴표만 열림 · "" · 따옴표 안 줄바꿈 · CRLF · 맨 앞 BOM · 빈 줄 건너뜀).
// 시험(csv-summary.test.ts)이 parseCsv 와 값이 같은지 대조한다.

export type CsvSummary =
  | { ok: true; columnCount: number; rowCount: number }
  | { ok: false; reason: string }

export const REASON_EMPTY = "파일이 비어 있어 열 · 행 수를 읽지 못했습니다"
export const REASON_UTF16 = "UTF-16 파일은 이 화면에서 읽지 않습니다"
export const REASON_NOT_COMMA = "쉼표로 나뉜 CSV 가 아닌 듯해 열 · 행 수를 읽지 못했습니다"
export const REASON_QUOTE = "따옴표가 닫히지 않아 열 · 행 수를 읽지 못했습니다"
export const REASON_XLSX = "XLSX · XLS 는 이 화면에서 열 · 행 수를 읽지 않습니다"
export const REASON_IO = "파일을 읽지 못했습니다"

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
    const rest = l[0] === 0xef && l[1] === 0xbb && l[2] === 0xbf ? [] : l
    if (rest.length) this.scan(Uint8Array.from(rest), 0)
  }

  private endRow(): void {
    if (this.cellIdx === 0 && this.cellBlank) {
      if (this.records === 0) {
        this.sawTab = false
        this.sawSemi = false
      }
    } else {
      this.records++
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
        this.endRow()
        this.skipLF = true
      } else if (b === LF) {
        this.endRow()
      } else {
        if (this.records === 0) {
          if (b === TAB) this.sawTab = true
          else if (b === SEMI) this.sawSemi = true
        }
        this.cellEmpty = false
        if (!isSpace(b)) this.cellBlank = false
      }
    }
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
    if (!this.cellEmpty || this.cellIdx > 0) this.endRow()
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

const YIELD_MS = 30

export type ReadableBlob = { name: string; stream(): ReadableStream<Uint8Array> }

/**
 * 올린 파일 → 열 수 · 행 수. CSV 만 센다. 파일 전체를 메모리에 올리지 않고 조각으로 읽는다.
 * signal 이 서면 읽기를 멈추고 reason=REASON_IO 를 돌려준다(부르는 쪽이 낡은 결과로 버린다).
 */
export async function summarizeUpload(file: ReadableBlob, signal?: AbortSignal): Promise<CsvSummary> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return { ok: false, reason: REASON_XLSX }
  const scanner = new CsvScanner()
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  try {
    reader = file.stream().getReader()
    let last = Date.now()
    for (;;) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {})
        return { ok: false, reason: REASON_IO }
      }
      const { done, value } = await reader.read()
      if (done) break
      scanner.push(value)
      // 큰 파일에서 화면이 얼지 않게 가끔 이벤트 루프를 놓아 준다
      if (Date.now() - last > YIELD_MS) {
        await new Promise((r) => setTimeout(r, 0))
        last = Date.now()
      }
    }
    return scanner.finish()
  } catch {
    return { ok: false, reason: REASON_IO }
  } finally {
    reader?.releaseLock()
  }
}
