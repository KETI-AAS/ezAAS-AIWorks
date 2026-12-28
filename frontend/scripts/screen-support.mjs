// 화면 부품을 브라우저 없이 그려 보는 시험의 공통 준비(카드 0371). 먼저 부르면 import 길 · tsx · next 를 이어 준다.
//   nav.search = "model=reg-1"  주소 질의 · nav.pathname · nav.pushed(router 로 간 곳)
//   jobs.value = {...}          useBackgroundJobs 가 돌려줄 값. jobs.real = true 를 import 전에 두면 진짜 공급자를 쓴다
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

export const nav = (globalThis.__nav = { search: "", pathname: "/", pushed: [] })
export const jobs = (globalThis.__jobs = { value: {}, real: false })

const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`
const NAVIGATION = js(`const n = globalThis.__nav
const go = (to) => void n.pushed.push(to)
export const useRouter = () => ({ push: go, replace: go, refresh() {}, back() {} }), usePathname = () => n.pathname, useSearchParams = () => new URLSearchParams(n.search), notFound = () => null, redirect = () => null`)
const PROVIDER = js("export const useBackgroundJobs = () => globalThis.__jobs.value")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: NAVIGATION, shortCircuit: true }
    if (spec.endsWith("/background-job-provider") && !jobs.real) return { url: PROVIDER, shortCircuit: true }
    if (spec === "lucide-react") return { url: pathToFileURL(require.resolve(spec)).href, shortCircuit: true }
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    if (/^next\/[\w-]+$/.test(spec)) return next(`${spec}.js`, context)
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith("file:") && url.endsWith(".tsx")) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

export const load = (path) => import(pathToFileURL(join(root, path)).href)
export const React = require("react")
export const h = React.createElement
const { renderToStaticMarkup } = require("react-dom/server")
export const html = (el) => renderToStaticMarkup(el)
export const textOf = (el) => html(el).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()

/** 브라우저 저장소 흉내 */
export function memoryStorage(first = {}) {
  const m = new Map(Object.entries(first))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), map: m }
}

/** window 를 세운다. addresses 에 바꾼 주소가 쌓인다. */
export function fakeWindow({ localStorage = memoryStorage(), sessionStorage = memoryStorage() } = {}) {
  const addresses = []
  globalThis.window = { localStorage, sessionStorage, addEventListener() {}, removeEventListener() {}, location: { href: "http://front.test/", pathname: "/", search: "" }, history: { state: null, replaceState: (_s, _t, url) => void addresses.push(url), pushState() {}, go() {} } }
  return { addresses, localStorage, sessionStorage }
}
