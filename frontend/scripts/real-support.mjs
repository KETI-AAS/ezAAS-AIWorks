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

// ---- 가짜 응답 재료: 실제 응답의 칸 이름 · 지어낸 값 ----
export const modelRow = (over = {}) => ({
  ai_model_id: 1, first_version_id: 5, name: "시험 모델 가", task_type: "classification", license: null, description: "시험용 설명", tags: ["t1"],
  created_at: "2026-01-02T03:04:05+00:00", version_count: 1, latest_version: { ai_model_version_id: 5, version: "v1", created_at: "2026-01-02T03:04:05+00:00" },
  framework: "toy", algorithm: "toy-algo", file_extension: ".zip", program_language: "Python 3.11", metrics: {}, input_features: ["a", "b"], output_notes: ["y"],
  learning_kind: null, input_kind: "tabular", input_fields: [], output_fields: [], hyperparameters: [], model_file: null,
  dataset: { ai_dataset_id: 9, name: "시험 데이터 A" }, pair: { aas_composition_id: 3, aas_identifier: null, aas_version_label: null },
  serving: { readiness_state: "ready", modality: "tabular", problem_type: "classification" },
  ...over,
})
export const datasetRow = (over = {}) => ({
  ai_dataset_id: 9, name: "시험 데이터 A", task_type: "classification", license: null, description: null, tags: [], created_at: "2026-01-01T00:00:00+00:00",
  product_aas_identifier: null, version_count: 1, pair_count: 1, version: { aid_version_id: 21, version: "v1", created_at: "2026-01-01T00:00:00+00:00" },
  records: 100, columns: 3, file_size_bytes: 10, file_format: "csv", labeled: true, label_classes: [], target: null, source: null, source_license: null,
  source_version: null, attribution: null, contact: {},
  ...over,
})
export const pairLine = (over = {}) => ({
  aas_composition_id: 3, ai_model_id: 1, model_name: "시험 모델 가", ai_dataset_id: 9, dataset_name: "시험 데이터 A", aas_identifier: null, aas_version_label: null,
  created_at: "2026-01-02T03:04:05+00:00", ...over,
})
export const modelDetail = (over = {}) => ({
  ...modelRow(), environment: null, versions: [{ ai_model_version_id: 5, version: "v1", created_at: "2026-01-02T03:04:05+00:00", metrics: {}, framework: "toy", algorithm: "toy-algo" }],
  pairs: [pairLine()], overrides: {}, lineage: [], ancestry: [], ...over,
})
export const datasetDetail = (over = {}) => ({
  ...datasetRow(), environment: null, versions: [{ aid_version_id: 21, version: "v1", created_at: "2026-01-01T00:00:00+00:00", records: 100, columns: 3 }],
  pairs: [pairLine()], ...over,
})
export const storageRow = (id, over = {}) => ({
  storage_object_id: id, bucket_name: "bkt", object_key: `k/${id}`, file_name: `f${id}.zip`, object_type: null, size_bytes: 1000 + id, content_hash: null,
  content_type: null, created_at: "2026-01-03T00:00:00+00:00", created_by_app_user_id: null, used_by: [{ table: "model_version", column: "c", id: 5, label: "라벨" }],
  ...over,
})
export const registration = (v = 5) => ({
  ai_model_version_id: v, ai_model_id: 1, name: "시험 모델 가", task_type: "classification", created_at: "2026-01-02T03:04:05+00:00", aas_composition_id: 3,
  aas_identifier: null, aas_version_label: null,
  dataset: { ai_dataset_id: 9, name: "시험 데이터 A", product_aas_identifier: null, undecided: false, current_aid_version_id: 21, current_version: "v1" },
})
export const readyContract = (v = 5) => ({ ai_model_version_id: v, prepared: true, modality: "tabular", problem_type: "classification", features: [{ name: "a", dtype: "float" }], provenance: null })
