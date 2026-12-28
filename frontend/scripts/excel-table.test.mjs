// 엑셀 → CSV 와 같은 표(카드 0366). 등록 서비스 tests/test_excel_table.py 와 같은 엑셀 · 같은 기대 CSV 를 읽는다.  node --test scripts/excel-table.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:")) base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base) for (const c of [`${base}.ts`, `${base}.tsx`]) if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})
const load = (path) => import(pathToFileURL(join(root, path)).href)
const X = await load("lib/register/excel-table.ts")
const { readDatasetHead } = await load("lib/register/bundle/auto-input.ts")
const { labelsFromDataset } = await load("lib/register/pcb-defaults.ts")

const dir = join(root, "../services/registry-engine/tests/fixtures/excel")
const cases = JSON.parse(readFileSync(join(dir, "cases.json"), "utf8"))
const book = (name) => new File([readFileSync(join(dir, name))], name)
// 받은 곳의 줄바꿈 설정(CRLF)을 되돌린다
const ISO_EDGES = ["2026-01-02", "2026-01-02T08:29:59.99999979045242400", "08:30", "PT30H5M0.000S", "1900-02-27", "2026-02-30", "", "T", "n/a"]
const csvText = (name) => readFileSync(join(dir, name), "utf8").replaceAll("\r\n", "\n")

for (const c of cases.tables)
  test(`${c.file} 의 시트 ${c.sheet} 는 같은 내용의 CSV 와 바이트까지 같다`, async () => {
    const read = await X.readExcel(book(c.file), c.sheet)
    assert.equal(read.ok, true, read.reason)
    assert.deepEqual([read.sheets, read.dropped], [c.sheets, c.dropped])
    assert.equal(await X.excelCsvFile(c.file, read).text(), csvText(c.csv))
  })

test("바꾼 CSV 는 CSV 를 올린 것과 같은 열 · 앞 줄 · 분류 값을 낸다", async () => {
  for (const c of cases.tables.filter((c) => c.file !== "raw-xml.xlsx")) {
    const target = c.file === "dates.xlsx" ? "plain" : "label"
    const fromExcel = X.excelCsvFile(c.file, await X.readExcel(book(c.file), c.sheet))
    const fromCsv = new File([csvText(c.csv)], c.csv)
    const head = await readDatasetHead(fromExcel, target)
    assert.equal(head.ok && head.targetFound, true)
    assert.deepEqual(head, await readDatasetHead(fromCsv, target))
    assert.deepEqual(await labelsFromDataset(fromExcel, target), await labelsFromDataset(fromCsv, target))
  }
})

test("표로 읽을 수 없으면 추측하지 않고 까닭을 준다", async () => {
  const reason = async (file) => (await X.readExcel(file)).reason
  const [blankName, formula, empty] = cases.refused
  assert.equal(await reason(book(blankName)), X.EXCEL_NO_HEADER)
  assert.equal(await reason(book(formula)), X.EXCEL_FORMULA)
  assert.equal(await reason(book(empty)), X.EXCEL_EMPTY)
  assert.equal(await reason(new File(["PK broken"], "a.xlsx")), X.EXCEL_BROKEN)
})

test("여러 시트면 파일 이름에 시트를 적고, 하나면 엑셀 이름 그대로다", async () => {
  const name = async (file, sheet) => X.excelCsvFile(`내 ${file}`, await X.readExcel(book(file), sheet)).name
  assert.equal(await name("one-sheet.xlsx", 0), "내 one-sheet.csv")
  assert.equal(await name("many-sheets.xlsx", 1), "내 many-sheets_조건 & 값.csv")
})

test("수 · 날짜 글의 가장자리는 서비스와 같다", () => {
  assert.deepEqual(["1E+20", "1E+21", "1E-6", "-1.25E-7", "100", "abc"].map(X.numberText), ["100000000000000000000", "1e+21", "0.000001", "-1.25e-7", "100", "abc"])
  assert.deepEqual(["1", "59", "61", "-1", "2958466"].map((v) => X.dateText(v, "date", false)), ["1900-01-01", "1900-02-28", "1900-03-01", "-1", "2958466"])
})

test("Strict 날짜 글의 가장자리는 서비스와 같다", () => {
  const read = (style, date1904 = false) => (v) => X.isoText(v, style, date1904)
  assert.deepEqual(ISO_EDGES.map(read(null)), ["2026-01-02", "2026-01-02T08:30:00", "08:30:00", "30:05:00", "1900-02-28", null, null, null, null])
  assert.deepEqual([read("datetime")("2026-01-03"), read("date", true)("2026-01-02"), read(null, true)("1903-12-31")], ["2026-01-03T00:00:00", "2026-01-02", null])
})

test("열 이름과 칸 글의 _xHHHH_ 는 한 번만 푼다", async () => {
  const read = await X.readExcel(book("excel-crlf.xlsx"))
  assert.deepEqual([read.headers[0], read.rows[1][1]], ["temp\n(C)", "a_x000D_b"])
})

test("열 설명표 시트는 데이터로 읽지 않는다", async () => {
  const guide = new File([readFileSync(join(dir, "refuse-guide.xlsx"))], "guide.xlsx")
  assert.equal((await X.readExcel(guide)).reason, X.EXCEL_GUIDE)
  assert.equal((await X.readExcel(guide, 1)).ok, true, "같은 파일의 데이터 시트는 고를 수 있다")
})
