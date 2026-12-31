// 추론 결과 표 → 엑셀(xlsx) 파일(카드 0380 · 사람 12-29). React 없음. xlsx 는 XML 다섯 개를 담은 zip 이라 등록 화면의 zip 쓰기를 그대로 쓴다.
import { storeZip } from "@/lib/register/bundle/store-zip"
import type { ResultTable } from "@/lib/works/table-infer/result"

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
/** 엑셀 시트 하나 · 칸 하나의 상한. 넘으면 엑셀이 열지 못한다. */
const MAX_ROWS = 1_048_576
const MAX_CELL = 32_767

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const PKG = "http://schemas.openxmlformats.org/package/2006"

const PARTS: Record<string, string> = {
  "[Content_Types].xml": `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${XLSX_TYPE}.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  "_rels/.rels": `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  "xl/workbook.xml": `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="추론 결과" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
}

const ENTITY: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" }

/** XML 에 담을 수 없는 글자(제어 글자 · 반쪽 글자)는 빼고, 엑셀이 글자 코드로 읽는 _xHHHH_ 꼴은 글자 그대로 남게 한다. */
const xmlText = (s: string) =>
  s
    .slice(0, MAX_CELL)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/_(?=x[0-9a-fA-F]{4}_)/g, "_x005F_")
    .replace(/[&<>]/g, (c) => ENTITY[c])

/** CSV 로 넣은 정답은 글로 온다. 수로 적힌 것만 수로 — 007 같은 이름표와 17자리가 넘는 번호는 글 그대로. */
function asNumber(s: string): number | null {
  const m = /^-?((?:0|[1-9]\d*)(?:\.\d+)?)(?:[eE][+-]?\d+)?$/.exec(s)
  if (!m || m[1].replace(".", "").length > 17) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function cellXml(ref: string, value: unknown, textNumbers: boolean): string {
  if (value === null || value === undefined || value === "") return ""
  const v = textNumbers && typeof value === "string" ? (asNumber(value) ?? value) : value
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`
  if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`
  const text = typeof v === "object" ? JSON.stringify(v) : String(v)
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`
}

/** 0 → A, 26 → AA */
function columnName(n: number): string {
  let name = ""
  for (let k = n + 1; k > 0; k = Math.floor((k - 1) / 26)) name = String.fromCharCode(65 + ((k - 1) % 26)) + name
  return name
}

/** 표 → xlsx. textNumbers 는 글로 온 수를 수 칸으로 둘 열 번호(정답 열). */
export async function tableXlsx({ headers, rows }: ResultTable, textNumbers: ReadonlySet<number> = new Set()): Promise<Blob> {
  if (rows.length + 1 > MAX_ROWS) throw new RangeError("엑셀 시트 하나에 담을 수 있는 줄 수를 넘었습니다")
  const columns = headers.map((_, i) => columnName(i))
  const line = (cells: unknown[], n: number, head = false) => `<row r="${n}">${cells.map((v, i) => cellXml(`${columns[i]}${n}`, v, !head && textNumbers.has(i))).join("")}</row>`
  const sheet = [`${HEAD}<worksheet xmlns="${MAIN}"><sheetData>`, line(headers, 1, true), ...rows.map((r, i) => line(r, i + 2)), "</sheetData></worksheet>"]
  const zip = await storeZip([...Object.entries(PARTS).map(([name, xml]) => ({ name, data: new Blob([xml]) })), { name: "xl/worksheets/sheet1.xml", data: new Blob(sheet) }])
  return new Blob([zip], { type: XLSX_TYPE })
}

/** (추론)<모델 이름>_<YYYYMMDD>.xlsx. 날짜는 받는 사람 컴퓨터의 날짜다. 파일 이름에 못 쓰는 글자는 _ 로. */
export function resultXlsxName(modelName: string, at: Date): string {
  // eslint-disable-next-line no-control-regex
  const safe = modelName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "모델"
  const day = `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, "0")}${String(at.getDate()).padStart(2, "0")}`
  return `(추론)${safe}_${day}.xlsx`
}
