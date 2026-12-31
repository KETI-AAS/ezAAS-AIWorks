// 추론 결과 엑셀 받기 — 칸 값 · 파일 이름(카드 0380). 의존 없음:  node --test scripts/result-xlsx.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    // 라우터는 그리는 동안 부르기만 하면 된다.
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} }), usePathname = () => '/', useSearchParams = () => new URLSearchParams()"), shortCircuit: true }
    if (spec === "next/link" || spec === "next/image") return next(`${spec}.js`, context)
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith("file:") && url.endsWith(".tsx")) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const render = (Component, props) => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  return renderToStaticMarkup(React.createElement(Component, props))
}

const X = await load("lib/works/table-infer/result-xlsx.ts")
const R = await load("lib/works/table-infer/result.ts")
const { readExcel } = await load("lib/register/excel-table.ts")
/** 압축 없는 zip 이라 시트 XML 이 파일 글 안에 그대로 있다. */
const sheetXml = async (blob) => {
  const all = await blob.text()
  return all.slice(all.indexOf("<sheetData>"), all.indexOf("</sheetData>"))
}

test("넣은 값 · 예측 · 정답이 우리 엑셀 읽기로 그대로 되읽힌다 — 한글 머리 · 빗금 · 기호 · 여러 예측", async () => {
  const input = { rows: [{ "C/V SPEED": 1.25, 메모: "a<b & \"c\" _x000D_ \u0001끝" }, { "C/V SPEED": -3, 메모: null }], answers: ["1.0", "0.5"] }
  const table = R.resultTable(["C/V SPEED", "메모"], input, [{ A1523: 1.2002618975338082, p: 1e-7 }, { A1523: 2, p: 0.5 }])
  const blob = await X.tableXlsx(table, new Set([4]))
  assert.equal(blob.type, X.XLSX_TYPE)
  const read = await readExcel(blob)
  assert.equal(read.ok, true)
  assert.deepEqual(read.sheets, ["추론 결과"])
  assert.deepEqual(read.headers, ["C/V SPEED", "메모", "예측 A1523", "예측 p", "정답"])
  assert.deepEqual(read.rows, [["1.25", 'a<b & "c" _x000D_ 끝', "1.2002618975338082", "1e-7", "1"], ["-3", "", "2", "0.5", "0.5"]])
})

test("수는 수 칸 · 이름표는 글 칸 — 글로 온 정답은 수로 적힌 것만 수로, 입력 글은 바꾸지 않는다", async () => {
  const xml = await sheetXml(await X.tableXlsx({ headers: ["이름표", "예측", "정답"], rows: [["12", 0.1, "2"], ["x", true, "007"], ["y", Number.NaN, "양품"], ["z", [1, 2], "123456789012345678"]] }, new Set([2])))
  const cell = (ref) => new RegExp(`<c r="${ref}"([^>]*)>(?:<v>|<is><t[^>]*>)([^<]*)<`).exec(xml).slice(1)
  assert.deepEqual(["A2", "B2", "C2"].map(cell), [[' t="inlineStr"', "12"], ["", "0.1"], ["", "2"]])
  assert.deepEqual(["B3", "C3", "B4", "C4", "B5", "C5"].map(cell), [[' t="b"', "1"], [' t="inlineStr"', "007"], [' t="inlineStr"', "NaN"], [' t="inlineStr"', "양품"], [' t="inlineStr"', "[1,2]"], [' t="inlineStr"', "123456789012345678"]])
})

test("열이 26개를 넘어도 칸 자리가 맞다", async () => {
  const n = 703
  const xml = await sheetXml(await X.tableXlsx({ headers: Array.from({ length: n }, (_, i) => `h${i}`), rows: [] }))
  for (const [ref, i] of [["Z1", 25], ["AA1", 26], ["ZZ1", 701], ["AAA1", 702]]) assert.match(xml, new RegExp(`<c r="${ref}"[^>]*><is><t[^>]*>h${i}<`))
})

test("파일 이름은 (추론)모델이름_받는 날(이 컴퓨터 날짜).xlsx — 못 쓰는 글자는 _", () => {
  // 한국 아침 8시는 UTC 로 전날이다
  assert.equal(X.resultXlsxName("검수2 정상 모델", new Date(2026, 11, 9, 8, 0)), "(추론)검수2 정상 모델_20261209.xlsx")
  assert.equal(X.resultXlsxName('C/V:"속도"', new Date(2026, 0, 2)), "(추론)C_V__속도__20260102.xlsx")
})

test("결과 화면에 엑셀 받기가 CSV 받기보다 앞에 있다", async () => {
  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const html = render(TableResult, { fields: [], input: null, result: { predictions: [1, 2], prediction_count: 2, execution_ms: null }, check: null, fileName: "r.csv", modelName: "모델" })
  assert.ok(html.indexOf("결과 엑셀 받기") > 0 && html.indexOf("결과 엑셀 받기") < html.indexOf("결과 CSV 받기"))
})
