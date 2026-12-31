// 엑셀(xlsx) 시트 하나 → CSV 와 같은 표(카드 0366). React 없음. 읽은 뒤의 길(열 읽기 · 맞히는 열 · 미리 보기 · 지문)은 모두 CSV 길을 그대로 쓴다.
// 규칙은 등록 서비스 app/dataset_summary_xlsx.py 의 read_table 과 같다. 한쪽만 고치지 않는다 — 같은 시험 엑셀(services/registry-engine/tests/fixtures/excel)로 둘을 맞댄다.
// 제목 줄 = 표 폭(시트에서 값이 있는 열 전체)을 빈 칸 없이 채운 첫 줄 · 그 위 줄은 버리고 센다 · 날짜는 ISO 글 · 병합 칸은 왼쪽 위 값만 · 수식은 저장된 값만.
import { itemText, readZip, type ZipItem } from "@/lib/register/bundle/zip-top"

export const MAX_SHEET_ROWS = 500_000
/** 푼 시트 XML 하나의 상한. 넘으면 브라우저가 멈출 수 있어 읽지 않는다. */
export const MAX_XML_BYTES = 200_000_000
/** 열 설명표의 머리에만 있는 칸(서비스 hub_dataset.MARK)과 그것을 찾는 앞 줄 수 */
const GUIDE_MARK = "column_name"
const GUIDE_ROWS = 20

export const EXCEL_BROKEN = "엑셀 파일을 열지 못했어요. 암호가 걸렸거나 깨진 파일인지 확인하고, .xlsx 로 다시 저장해 올려 주세요."
export const EXCEL_TOO_BIG = "엑셀 시트가 너무 커서 읽지 못했어요. 같은 내용의 CSV 파일로 저장해 올려 주세요."
export const EXCEL_EMPTY = "이 시트에는 값이 없어요. 데이터가 있는 시트를 골라 주세요."
export const EXCEL_NO_HEADER = "이 시트에서 제목 줄을 찾지 못했어요. 모든 열에 이름이 적힌 줄이 있어야 하고, 표 옆에 다른 글이 없어야 해요."
export const EXCEL_FORMULA = "계산된 값이 저장되지 않은 수식 칸이 있어요. 엑셀에서 파일을 열어 저장한 뒤 다시 올려 주세요."
export const EXCEL_GUIDE = "이 시트는 데이터가 아니라 열 설명표예요. 데이터가 있는 시트를 고르거나 다른 파일을 올려 주세요."

export type ExcelRead =
  | { ok: true; sheets: string[]; sheet: number; /** 제목 줄 위에서 버린 줄 수(빈 줄은 세지 않는다) */ dropped: number; headers: string[]; rows: string[][] }
  | { ok: false; sheets: string[]; sheet: number; reason: string }

export const isExcelName = (name: string) => name.toLowerCase().endsWith(".xlsx")

class Refused extends Error {}

// ── XML: 이 파일들에 나오는 꼴만 읽는 작은 훑기(브라우저 DOMParser 는 큰 시트를 통째로 나무로 만든다) ──

type Tag = { name: string; open: boolean; close: boolean; attrs: string; /** 태그 바로 뒤의 글(풀기 전) */ text: string }

function* tags(xml: string): Generator<Tag> {
  if (xml.includes("<!DOCTYPE")) throw new Refused(EXCEL_BROKEN)
  const re = /<(\/?)(?:[\w.-]+:)?([\w.-]+)([^<>"']*(?:(?:"[^"]*"|'[^']*')[^<>"']*)*)>([^<]*)/g
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const self = m[3].endsWith("/")
    yield { name: m[2], open: m[1] === "", close: m[1] === "/" || self, attrs: m[3], text: m[4] }
  }
}

const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }
const plain = (s: string) =>
  (s.includes("\r") ? s.replace(/\r\n?/g, "\n") : s).replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITY[name] ?? all),
  )

/** 칸의 글에만 쓰는 _xHHHH_ 표기(_x000D_ = CR · _x005F_ = 글자 그대로의 밑줄)를 풀고 줄바꿈을 LF 로 맞춘다. 빈 글자(0000)와 반쪽 글자(D800~DFFF)는 저장할 수 없어 적힌 그대로 둔다. */
const cellWords = (s: string) =>
  (s.includes("_x") ? s.replace(/_x(?!0000|[dD][89a-fA-F])([\da-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : s).replace(/\r\n?/g, "\n")

const ATTR = new Map<string, RegExp>() // 칸마다 새로 만들면 큰 시트에서 느리다
/** 이름공간 앞붙이를 뗀 이름으로 속성 하나. 없으면 null. */
function attr(attrs: string, name: string): string | null {
  let re = ATTR.get(name)
  if (!re) ATTR.set(name, (re = new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)))
  const m = re.exec(attrs)
  return m ? plain(m[1] ?? m[2]) : null
}

// ── 통합 문서 ──

type Book = { sheets: { name: string; path: string }[]; date1904: boolean }

async function part(file: Blob, items: ZipItem[], path: string): Promise<string | null> {
  const item = items.find((i) => i.name === path)
  if (!item) return null
  if (item.size > MAX_XML_BYTES) throw new Refused(EXCEL_TOO_BIG)
  const text = await itemText(file, item, MAX_XML_BYTES)
  if (text === null) throw new Refused(EXCEL_BROKEN)
  return text
}

function pathOf(target: string): string {
  if (target.startsWith("/")) return target.slice(1)
  const out: string[] = []
  for (const p of `xl/${target}`.split("/")) {
    if (p === "..") out.pop()
    else if (p !== "." && p !== "") out.push(p)
  }
  return out.join("/")
}

/** 보이는 데이터 시트만(숨긴 시트 · 차트 시트는 뺀다), 문서 차례대로. */
async function openBook(file: Blob, items: ZipItem[]): Promise<Book> {
  const book = await part(file, items, "xl/workbook.xml")
  const rels = await part(file, items, "xl/_rels/workbook.xml.rels")
  if (book === null || rels === null) throw new Refused(EXCEL_BROKEN)
  const targets = new Map<string, string>()
  for (const t of tags(rels)) {
    if (t.name !== "Relationship" || !t.open) continue
    const type = attr(t.attrs, "Type")
    if (type === null || type.endsWith("/worksheet")) targets.set(attr(t.attrs, "Id") ?? "", pathOf(attr(t.attrs, "Target") ?? ""))
  }
  const out: Book = { sheets: [], date1904: false }
  for (const t of tags(book)) {
    if (!t.open) continue
    // Excel 은 끝에 <x15:workbookPr> 를 하나 더 쓴다. 이 속성이 없는 태그는 앞에서 읽은 값을 바꾸지 않는다
    const base = t.name === "workbookPr" ? attr(t.attrs, "date1904") : null
    if (base !== null) out.date1904 = ["1", "true"].includes(base)
    if (t.name !== "sheet" || (attr(t.attrs, "state") ?? "visible") !== "visible") continue
    const path = targets.get(attr(t.attrs, "id") ?? "")
    if (path) out.sheets.push({ name: attr(t.attrs, "name") ?? "", path })
  }
  return out
}

function sharedStrings(xml: string | null): string[] {
  const out: string[] = []
  if (xml === null) return out
  let text = ""
  let phonetic = false // 읽는 법 표시(rPh)의 글은 칸의 글이 아니다
  for (const t of tags(xml)) {
    if (t.name === "rPh") phonetic = t.open && !t.close
    else if (t.name === "si") {
      if (t.open) text = ""
      if (t.close) out.push(cellWords(text))
    } else if (t.name === "t" && t.open && !t.close && !phonetic) text += plain(t.text)
  }
  return out
}

// ── 날짜 · 수 ──

type DateKind = "date" | "datetime" | "time" | "elapsed"

const builtinKind = (id: number): DateKind | null =>
  id === 22 ? "datetime" : id === 46 ? "elapsed" : (id >= 18 && id <= 21) || id === 45 || id === 47 ? "time" : (id >= 14 && id <= 17) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? "date" : null

/** 서식 글 → 날짜 · 시각 꼴. 따옴표 글 · 색 표시 · \글자는 뺀다. */
function customKind(code: string): DateKind | null {
  const bare = code.replace(/"[^"]*"|\\./g, "")
  if (/\[(h+|m+|s+)\]/i.test(bare)) return "elapsed"
  const c = bare.replace(/\[[^\]]*\]/g, "")
  if (!/[ymdhs]/i.test(c)) return null
  const clock = /[hs]/i.test(c)
  return /[yd]/i.test(c) ? (clock ? "datetime" : "date") : clock ? "time" : "date"
}

function dateStyles(xml: string | null): (DateKind | null)[] {
  const custom = new Map<string, string>()
  const out: (DateKind | null)[] = []
  let inside = false
  let formats = false // 조건부 서식(dxfs)의 numFmt 는 번호가 겹쳐도 칸 서식이 아니다
  if (xml !== null)
    for (const t of tags(xml)) {
      if (t.name === "numFmts") formats = t.open && !t.close
      else if (t.name === "numFmt" && t.open && formats) custom.set(attr(t.attrs, "numFmtId") ?? "", attr(t.attrs, "formatCode") ?? "")
      else if (t.name === "cellXfs") inside = t.open && !t.close
      else if (t.name === "xf" && t.open && inside) {
        const id = attr(t.attrs, "numFmtId") ?? "0"
        const code = custom.get(id)
        out.push(code === undefined ? builtinKind(Number(id)) : customKind(code))
      }
    }
  return out
}

/** 저장된 수 글 → 가장 짧은 십진 글(2.2999999999999998 → 2.3). 수가 아니면 그대로. */
export function numberText(raw: string): string {
  const n = Number(raw)
  return Number.isFinite(n) ? String(n) : raw
}

const DAY = 86_400_000
const two = (n: number) => String(n).padStart(2, "0")
function clockText(ms: number): string {
  const s = Math.floor(ms / 1000)
  const rest = ms % 1000
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${rest ? `.${String(rest).padStart(3, "0")}` : ""}`
}

/** 엑셀 날짜 수 → ISO 글. 날짜로 볼 수 없는 수(음수 · 9999년 뒤)는 수 그대로. */
export function dateText(raw: string, kind: DateKind, date1904: boolean): string {
  const serial = Number(raw)
  if (!Number.isFinite(serial) || serial < 0 || serial >= 2_958_466) return numberText(raw)
  const total = Math.floor(serial * DAY + 0.5)
  if (kind === "elapsed") return clockText(total)
  const day = Math.floor(total / DAY)
  const ms = total % DAY
  if (day === 0 && !date1904) return clockText(ms) // 날짜 없는 시각
  if (day === 0 && kind === "time") return clockText(ms)
  // 1900 체계의 60일(없는 2월 29일) 앞은 하루 어긋난다
  const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, day < 60 ? 31 : 30)
  const date = new Date(base + day * DAY).toISOString().slice(0, 10)
  return kind === "date" && ms === 0 ? date : `${date}T${clockText(ms)}`
}

const ISO = /^(?:(\d{4})-(\d\d)-(\d\d))?(?:T?(\d\d):(\d\d)(?::(\d\d(?:\.\d+)?))?)?Z?$/
const SPAN = /^PT(\d+)H(\d+)M(\d+(?:\.\d+)?)S$/

/** Strict 형식의 날짜 칸(t="d")은 수가 아니라 ISO 글이다(08:30 이 08:29:59.99999979 로 적힌다). 날짜 수로 되돌려 같은 길로 읽는다. 날짜 글이 아니면 null. */
export function isoText(raw: string, style: DateKind | null, date1904: boolean): string | null {
  const span = SPAN.exec(raw)
  const m = span ? null : ISO.exec(raw)
  if (!span && !m?.[1] && !m?.[4]) return null
  const [h, min, s] = span ? span.slice(1) : m!.slice(4)
  const clock = (Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0)) / 86_400
  if (!span && !m![1]) return dateText(String(clock), "time", date1904)
  let day = 0
  if (!span) {
    const at = new Date(`${m![1]}-${m![2]}-${m![3]}T00:00:00Z`)
    if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== raw.slice(0, 10)) return null
    day = Math.round((at.getTime() - Date.UTC(1899, 11, 30)) / DAY)
  }
  // Excel 은 1904 체계에서도 지난 시간을 1899-12-30 부터 센다
  const serial = day - (date1904 ? 1462 : 0) + clock
  return serial < 0 ? null : dateText(String(serial), style ?? (span ? "elapsed" : h === undefined ? "date" : "datetime"), date1904)
}

// ── 시트 ──

type Cell = { text: string; /** 글 칸(제목이 될 수 있다)인가 */ word: boolean }

function columnOf(ref: string | null, fallback: number): number {
  const letters = /^[A-Z]+/.exec(ref ?? "")
  if (!letters) return fallback
  let n = 0
  for (const ch of letters[0]) n = n * 26 + ch.charCodeAt(0) - 64
  return n - 1
}

function* sheetRows(xml: string, strings: string[], styles: (DateKind | null)[], date1904: boolean): Generator<Map<number, Cell>> {
  let row = new Map<number, Cell>()
  let at = -1
  let kind = "n"
  let style = 0
  let value: string | null = null
  let formula = false
  let phonetic = false
  let inside = false
  const endCell = () => {
    const date = styles[style]
    if (value === null || value === "") {
      if (formula && kind !== "str") throw new Refused(EXCEL_FORMULA)
      return
    }
    const iso = kind === "d" ? isoText(value, date ?? null, date1904) : null
    const cell: Cell =
      kind === "s"
        ? { text: strings[Number(value)] ?? "", word: true }
        : kind === "b"
          ? { text: value === "1" ? "true" : "false", word: false }
          : kind !== "n"
            ? { text: iso ?? cellWords(value), word: iso === null }
            : { text: date ? dateText(value, date, date1904) : numberText(value), word: false }
    if (cell.text.trim() !== "") row.set(at, cell)
  }
  for (const t of tags(xml)) {
    if (t.name === "sheetData") inside = t.open && !t.close
    if (!inside) continue
    if (t.name === "row") {
      if (t.open) {
        row = new Map()
        at = -1
      }
      if (t.close && row.size > 0) yield row
    } else if (t.name === "c") {
      if (t.open) {
        at = columnOf(attr(t.attrs, "r"), at + 1)
        kind = attr(t.attrs, "t") ?? "n"
        style = Number(attr(t.attrs, "s") ?? "0")
        value = null
        formula = false
      }
      if (t.close) endCell()
    } else if (t.name === "f" && t.open) formula = true
    else if (t.name === "rPh") phonetic = t.open && !t.close
    else if (t.open && !t.close && !phonetic && (t.name === "v" || (t.name === "t" && kind === "inlineStr"))) value = (value ?? "") + plain(t.text)
  }
}

function tableOf(rows: Iterable<Map<number, Cell>>): { dropped: number; headers: string[]; rows: string[][] } {
  const all: Map<number, Cell>[] = []
  let first = Infinity
  let last = -1
  let head = -1
  for (const row of rows) {
    if (all.length > MAX_SHEET_ROWS) throw new Refused(EXCEL_TOO_BIG)
    if (all.length < GUIDE_ROWS) for (const c of row.values()) if (c.text.trim().toLowerCase() === GUIDE_MARK) throw new Refused(EXCEL_GUIDE)
    for (const i of row.keys()) {
      if (i < first || i > last) head = -1 // 표가 더 넓다 — 앞에서 찾은 줄은 제목 줄이 아니다
      first = Math.min(first, i)
      last = Math.max(last, i)
    }
    if (head < 0 && row.size === last - first + 1) head = all.length
    all.push(row)
  }
  if (all.length === 0) throw new Refused(EXCEL_EMPTY)
  // 위에 버린 줄이 있는데 찾은 줄에 수 · 날짜가 있으면 자료 줄이다(제목 하나가 빈 표). 추측하지 않는다
  if (head < 0 || (head > 0 && [...all[head].values()].some((c) => !c.word))) throw new Refused(EXCEL_NO_HEADER)
  const line = (row: Map<number, Cell>) => Array.from({ length: last - first + 1 }, (_, i) => row.get(first + i)?.text ?? "")
  return { dropped: head, headers: line(all[head]).map((h) => h.trim()), rows: all.slice(head + 1).map(line) }
}

/** 시트 하나를 표로. sheet 는 보이는 시트의 차례(처음은 0). */
export async function readExcel(file: Blob, sheet = 0): Promise<ExcelRead> {
  let sheets: string[] = []
  try {
    const items = await readZip(file)
    if (!items) throw new Refused(EXCEL_BROKEN)
    const book = await openBook(file, items)
    sheets = book.sheets.map((s) => s.name)
    const pick = book.sheets[sheet]
    if (!pick) throw new Refused(EXCEL_BROKEN)
    const xml = await part(file, items, pick.path)
    if (xml === null) throw new Refused(EXCEL_BROKEN)
    const strings = sharedStrings(await part(file, items, "xl/sharedStrings.xml"))
    const styles = dateStyles(await part(file, items, "xl/styles.xml"))
    return { ok: true, sheets, sheet, ...tableOf(sheetRows(xml, strings, styles, book.date1904)) }
  } catch (e) {
    return { ok: false, sheets, sheet, reason: e instanceof Refused ? e.message : EXCEL_BROKEN }
  }
}

// lib/inference/csv 의 toCsv 는 표 계산기에서 열 것이라 「=」 앞에 ' 를 붙인다. 여기 것은 데이터라 값을 바꾸지 않는다.
const csvCell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** 읽은 표 → 올릴 CSV 파일. 같은 엑셀 · 같은 시트면 바이트도 같다(지문이 같다). 시트가 여럿이면 이름에 시트를 적는다. */
export function excelCsvFile(name: string, read: Extract<ExcelRead, { ok: true }>): File {
  const base = name.replace(/\.xlsx$/i, "")
  const body = [read.headers, ...read.rows].map((r) => `${r.map(csvCell).join(",")}\n`)
  return new File(body, `${base}${read.sheets.length > 1 ? `_${read.sheets[read.sheet]}` : ""}.csv`, { type: "text/csv" })
}
