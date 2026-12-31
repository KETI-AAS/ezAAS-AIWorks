// 출처: develop 535096b frontend/lib/registry/catalog.ts 그대로
// 서버 전용. 등록 서비스의 목록 · 상세 읽기 길(GET /catalog/...)을 부른다. 닿지 못하거나 꼴이 틀리면 지어내지 않고 unreachable / error 로 답한다.
// 쓰기 길은 없다. 없는 번호는 not_found.
import { registryEngineUrl } from "@/lib/config"
import { serverActorRecord } from "./actor-header"

import { parseDataset, parseDatasetDetail, parseItems, parseModel, parseModelDetail, parsePairDetail, parsePairLine, parseSupersededBy } from "./catalog-parse"
import type { CatalogDataset, CatalogDatasetDetail, CatalogModel, CatalogModelDetail, CatalogPairDetail, CatalogPairLine } from "./catalog-types"

export type CatalogResult<T> =
  | { kind: "ok"; data: T }
  | { kind: "not_found" }
  | { kind: "unreachable" }
  | { kind: "error"; code: string; message: string }

const bad = (what: string) => ({ kind: "error" as const, code: "catalog.bad_shape", message: `등록 서버가 올바르지 않은 응답을 보냈습니다: ${what}` })

async function get(path: string): Promise<{ status: number; body: unknown } | null> {
  try {
    const res = await fetch(`${registryEngineUrl()}${path}`, { cache: "no-store", headers: serverActorRecord("registry") })
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // 본문이 JSON 이 아니면 상태만으로 다룬다.
    }
    return { status: res.status, body }
  } catch {
    return null
  }
}

function errorOf(status: number, body: unknown) {
  const e = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error
  return {
    kind: "error" as const,
    code: typeof e?.code === "string" ? e.code : `http.${status}`,
    message: typeof e?.message === "string" ? e.message : `등록 서버 오류(${status})`,
  }
}

async function readList<T>(path: string, one: (v: unknown) => T | null, what: string): Promise<CatalogResult<T[]>> {
  const r = await get(path)
  if (!r) return { kind: "unreachable" }
  if (r.status !== 200) return errorOf(r.status, r.body)
  const items = parseItems(r.body, one)
  return items ? { kind: "ok", data: items } : bad(`${what} 목록`)
}

async function readOne<T>(path: string, one: (v: unknown) => T | null, what: string): Promise<CatalogResult<T>> {
  const r = await get(path)
  if (!r) return { kind: "unreachable" }
  if (r.status === 404) return { kind: "not_found" }
  if (r.status !== 200) return errorOf(r.status, r.body)
  const data = one(r.body)
  return data ? { kind: "ok", data } : bad(`${what} 상세`)
}

export const listCatalogModels = (): Promise<CatalogResult<CatalogModel[]>> => readList("/catalog/models?limit=200", parseModel, "모델")
export const listCatalogDatasets = (): Promise<CatalogResult<CatalogDataset[]>> => readList("/catalog/datasets?limit=200", parseDataset, "데이터셋")
export const listCatalogPairs = (): Promise<CatalogResult<CatalogPairLine[]>> => readList("/catalog/pairs?limit=200", parsePairLine, "학습 조합")
export const getCatalogModel = (versionId: number): Promise<CatalogResult<CatalogModelDetail>> =>
  readOne(`/catalog/models/${encodeURIComponent(String(versionId))}`, parseModelDetail, "모델")
/** 대신된 판(0289): 옛 판 번호 → 지금 살아 있는 새 판 번호. 안내할 것이 없으면(살아 있는 판 · 지운 판 · 없는 번호) not_found. */
export const getSupersededBy = (versionId: number): Promise<CatalogResult<number>> =>
  readOne(`/catalog/models/${encodeURIComponent(String(versionId))}/superseded`, parseSupersededBy, "대체 버전")
export const getCatalogDataset = (id: number): Promise<CatalogResult<CatalogDatasetDetail>> =>
  readOne(`/catalog/datasets/${encodeURIComponent(String(id))}`, parseDatasetDetail, "데이터셋")
export const getCatalogPair = (id: number): Promise<CatalogResult<CatalogPairDetail>> =>
  readOne(`/catalog/pairs/${encodeURIComponent(String(id))}`, parsePairDetail, "학습 조합")
