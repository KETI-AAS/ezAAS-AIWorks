// 서버 전용. AAS 카탈로그 화면의 재료를 두 서비스에서 읽는다(읽기만 한다).
//   RegistryEngine  GET /catalog/models · /catalog/datasets · /catalog/pairs · /catalog/models/{버전}
//   DatasetEngine   GET /api/v1/catalog/datasets · /api/v1/catalog/datasets/{번호}/aas
// 한쪽이 안 되어도 다른 쪽은 보인다 — 읽은 곳마다 상태(sources)를 따로 돌려준다. 지어내지 않는다.
import { datasetEngineUrl, isDatasetEngineLive, isRegistryEngineLive } from "@/lib/config"
import {
  getCatalogModel,
  listCatalogDatasets,
  listCatalogModels,
  listCatalogPairs,
  type CatalogResult,
} from "@/lib/registry/catalog"

import { columnConcepts, parseDatasetAas } from "./dataset-aas"
import { groupByModelAas, parseDatasetAasSummary, type GroupInput } from "./group"
import type { AasCatalog, DatasetAasSummary, DatasetColumnConcept, SourceState } from "./types"

/** 관계 보기에서 열 의미를 읽을 데이터셋 AAS 의 최대 수(aas.json 을 하나씩 읽으므로). */
const CONCEPT_LIMIT = 40
/** 버전 · 계보를 읽을 모델의 최대 수. */
const MODEL_DETAIL_LIMIT = 50

function registryFailure(r: CatalogResult<unknown>): string {
  if (r.kind === "unreachable") return "RegistryEngine 에 연결하지 못했습니다."
  if (r.kind === "error") return `${r.message} (${r.code})`
  return "목록을 읽지 못했습니다."
}

async function datasetEngineGet(
  path: string,
): Promise<{ ok: true; data: unknown } | { ok: false; message: string; status?: number }> {
  try {
    const res = await fetch(`${datasetEngineUrl()}/api/v1${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok)
      return {
        ok: false,
        status: res.status,
        message: `DatasetEngine 이 ${res.status} 로 답했습니다.`,
      }
    return { ok: true, data: await res.json() }
  } catch {
    return { ok: false, message: "DatasetEngine 에 연결하지 못했습니다." }
  }
}

async function loadRegistry(): Promise<{
  state: SourceState
  input: Omit<GroupInput, "datasetAas">
}> {
  const empty = { models: [], pairs: [], datasets: [] }
  if (!isRegistryEngineLive()) return { state: { kind: "off" }, input: empty }
  const [models, pairs, datasets] = await Promise.all([listCatalogModels(), listCatalogPairs(), listCatalogDatasets()])
  for (const r of [models, pairs, datasets]) {
    if (r.kind !== "ok")
      return {
        state: { kind: "error", message: registryFailure(r) },
        input: empty,
      }
  }
  if (models.kind !== "ok" || pairs.kind !== "ok" || datasets.kind !== "ok")
    return {
      state: { kind: "error", message: "목록을 읽지 못했습니다." },
      input: empty,
    }

  // 모델마다 상세(모든 버전 · 학습 계보). 상세를 못 읽은 모델은 목록의 대표 버전만으로 둔다.
  const details = await Promise.all(
    models.data.slice(0, MODEL_DETAIL_LIMIT).map((m) => getCatalogModel(m.first_version_id)),
  )
  return {
    state: { kind: "ok" },
    input: {
      models: models.data.map((model, i) => {
        const d = details[i]
        return d?.kind === "ok"
          ? {
              model,
              versions: d.data.versions,
              lineage: d.data.train_lineage ?? [],
            }
          : { model }
      }),
      pairs: pairs.data,
      datasets: datasets.data,
    },
  }
}

async function loadDatasetAasList(): Promise<{
  state: SourceState
  items: DatasetAasSummary[]
}> {
  if (!isDatasetEngineLive()) return { state: { kind: "off" }, items: [] }
  const r = await datasetEngineGet("/catalog/datasets")
  if (!r.ok) return { state: { kind: "error", message: r.message }, items: [] }
  const items = (Array.isArray(r.data) ? r.data : [])
    .map(parseDatasetAasSummary)
    .filter((x): x is DatasetAasSummary => x !== null)
  return { state: { kind: "ok" }, items }
}

/** 카탈로그 화면 · 관계 보기의 재료. withConcepts 면 데이터셋 AAS 마다 aas.json 을 읽어 열 의미를 붙인다. */
export async function loadAasCatalog(opts: { withConcepts?: boolean } = {}): Promise<AasCatalog> {
  const [registry, datasetAas] = await Promise.all([loadRegistry(), loadDatasetAasList()])
  const hubs = groupByModelAas({
    ...registry.input,
    datasetAas: datasetAas.items,
  })
  const catalog: AasCatalog = {
    hubs,
    sources: { registry: registry.state, dataset: datasetAas.state },
  }

  if (opts.withConcepts && datasetAas.items.length > 0) {
    const targets = datasetAas.items.slice(0, CONCEPT_LIMIT)
    const envs = await Promise.all(
      targets.map((d) => datasetEngineGet(`/catalog/datasets/${encodeURIComponent(d.datasetId)}/aas`)),
    )
    const conceptsByDataset: Record<string, DatasetColumnConcept[]> = {}
    targets.forEach((d, i) => {
      const e = envs[i]
      if (e.ok) conceptsByDataset[d.datasetId] = columnConcepts(parseDatasetAas(e.data))
    })
    catalog.conceptsByDataset = conceptsByDataset
  }
  return catalog
}

export type DatasetAasLoad =
  | { kind: "ok"; env: unknown; summary: DatasetAasSummary | null }
  | { kind: "not_found" }
  | { kind: "off" }
  | { kind: "error"; message: string }

/** 데이터셋 AAS 상세: aas.json 원문과 목록의 요약 한 줄. */
export async function loadDatasetAas(datasetId: string): Promise<DatasetAasLoad> {
  if (!isDatasetEngineLive()) return { kind: "off" }
  const [env, list] = await Promise.all([
    datasetEngineGet(`/catalog/datasets/${encodeURIComponent(datasetId)}/aas`),
    loadDatasetAasList(),
  ])
  if (!env.ok) return env.status === 404 ? { kind: "not_found" } : { kind: "error", message: env.message }
  return {
    kind: "ok",
    env: env.data,
    summary: list.items.find((d) => d.datasetId === datasetId) ?? null,
  }
}
