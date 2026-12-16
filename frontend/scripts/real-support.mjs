// 실제 어댑터 시험이 같이 쓰는 도구(시험 파일이 아니다). 가짜 fetch · 환경 값 · @/ 와 .ts 풀이.
// 가짜 응답은 실제 응답의 칸 이름만 빌리고 값은 지어낸 시험값이다.
import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

export const load = (path) => import(pathToFileURL(join(root, path)).href)

export const REGISTRY = "http://registry.test"
export const ENGINE = "http://engine.test"

/** 시험용 환경 값. 비밀이 아닌 지어낸 값. */
export function setEnv(extra = {}) {
  process.env.REGISTRY_ENGINE_URL = REGISTRY
  process.env.DEPLOY_ENGINE_URL = ENGINE
  process.env.DEPLOY_ENGINE_DEV_ACTOR_USER_ID = "7"
  delete process.env.AIWORKS_RELAY_TOKEN
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
}

/**
 * globalThis.fetch 를 가짜로 끼운다. routes 는 `경로(쿼리 포함)` → 응답.
 * 응답: 객체(JSON 본문, 200) | { status, body } | "throw"(연결 실패). 길이 없으면 404.
 * 돌려주는 값의 calls 에 부른 주소 · 머리글이 쌓인다.
 */
export function fakeFetch(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const headers = Object.fromEntries(new Headers(init.headers ?? {}).entries())
    calls.push({ url: String(url), headers })
    const path = String(url).replace(REGISTRY, "").replace(ENGINE, "")
    const hit = path in routes ? routes[path] : undefined
    if (hit === "throw") throw new TypeError("fetch failed")
    if (hit === undefined) return new Response(JSON.stringify({ error: { code: "not_found", message: "x" } }), { status: 404 })
    const { status, body } = hit && typeof hit === "object" && "status" in hit ? hit : { status: 200, body: hit }
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }
  return { calls, restore: () => void (globalThis.fetch = original) }
}
