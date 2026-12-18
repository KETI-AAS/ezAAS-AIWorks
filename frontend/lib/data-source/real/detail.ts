// 서버 전용. 실제 어댑터의 데이터셋 상세(dataset) · 짝 상세(pair) · AAS 읽기(aasEdit).
// 꼴이 아닌 번호와 서비스에 없는 번호(404)는 data 가 null 인 ok, 서비스를 읽지 못하면 아직 없음.
// 짝 상세를 화면 꼴로 묶는 load 함수는 develop 에 없어 여기서 새로 짠다(getCatalogPair + toAssetPair).
import type { AasEditData, AssetKind, DatasetPageData, InferenceMap, Loaded, PairPageData } from "@/lib/data-source/contract"
import { REAL_FIELDS } from "@/lib/data-source/fields"
import {
  aasEnvironmentFor,
  datasetFromPairLine,
  modelAtVersion,
  toAasEnvironment,
  toAssetPair,
  toDataset,
  toModel,
} from "@/lib/registry/catalog-adapter"
import { catalogDatasetId, catalogModelVersion, catalogPairId } from "@/lib/registry/catalog-ids"
import { getCatalogDataset, getCatalogModel, getCatalogPair, listCatalogModels } from "@/lib/registry/catalog"

import { storedFiles } from "./files"
import { inferenceEntryOf } from "./inference"
import { ok, performanceOf, shownPair, unavailable } from "./shared"

/** 데이터셋 상세 /datasets/regd-N. 연결된 모델마다 추론 가능 판정을 단다. */
export async function realDataset(id: string): Promise<Loaded<DatasetPageData | null>> {
  const datasetId = catalogDatasetId(id)
  if (datasetId === null) return ok(null)
  const r = await getCatalogDataset(datasetId)
  if (r.kind === "not_found") return ok(null)
  if (r.kind !== "ok") return unavailable()
  const d = r.data

  const modelIds = new Set(d.pairs.map((p) => p.ai_model_id))
  let linkedModels: DatasetPageData["linkedModels"] = []
  if (modelIds.size > 0) {
    const models = await listCatalogModels()
    if (models.kind !== "ok") return unavailable()
    linkedModels = models.data.filter((m) => modelIds.has(m.ai_model_id)).map(toModel)
  }
  const versionIds = d.versions.map((v) => v.aid_version_id)
  const [entries, files] = await Promise.all([
    Promise.all(linkedModels.map(async (m) => [m.id, await inferenceEntryOf(catalogModelVersion(m.id) ?? 0)] as const)),
    storedFiles("dataset_version", versionIds),
  ])
  const inference: InferenceMap = Object.fromEntries(entries)
  return ok({ dataset: toDataset(d), linkedModels, aasEnv: aasEnvironmentFor("dataset", toAasEnvironment(d.environment)), versionIds, inference, files, fields: REAL_FIELDS })
}

/** 짝 상세 /pairs/regp-N. 짝 상세 응답 안의 모델 · 데이터셋 상세로 화면 짝을 짓는다. 모델이 없는 짝은 그릴 수 없어 아직 없음. */
export async function realPair(id: string): Promise<Loaded<PairPageData | null>> {
  const pairId = catalogPairId(id)
  if (pairId === null) return ok(null)
  const r = await getCatalogPair(pairId)
  if (r.kind === "not_found") return ok(null)
  if (r.kind !== "ok") return unavailable()
  const d = r.data
  if (d.model === null) return unavailable()

  const model = toModel(d.model)
  const dataset = toDataset(d.dataset ?? datasetFromPairLine(d))
  const pair = shownPair(toAssetPair(d, model, dataset, d.model.serving?.readiness_state ?? null))
  const versionId = catalogModelVersion(model.id)
  return ok({
    pair,
    performance: performanceOf(d.model.metrics),
    inference: versionId === null ? null : await inferenceEntryOf(versionId),
    fields: REAL_FIELDS,
  })
}

/**
 * AAS 읽기. 저장된 AAS 가 없거나 너무 커서 생략됐으면(environment_omitted) 빈 AAS 를 그리지 않고 아직 없음.
 * 저장하는 길은 뒷단에 없다(읽기만).
 */
export async function realAasEdit(kind: AssetKind, id: string): Promise<Loaded<AasEditData | null>> {
  if (kind === "model") {
    const versionId = catalogModelVersion(id)
    if (versionId === null) return ok(null)
    const r = await getCatalogModel(versionId)
    if (r.kind === "not_found") return ok(null)
    if (r.kind !== "ok") return unavailable()
    const env = r.data.environment_omitted ? null : aasEnvironmentFor("model", toAasEnvironment(r.data.environment))
    if (env === null) return unavailable()
    return ok({ id, name: r.data.name, versions: modelAtVersion(r.data, versionId).model.versions, env })
  }
  const datasetId = catalogDatasetId(id)
  if (datasetId === null) return ok(null)
  const r = await getCatalogDataset(datasetId)
  if (r.kind === "not_found") return ok(null)
  if (r.kind !== "ok") return unavailable()
  const env = r.data.environment_omitted ? null : aasEnvironmentFor("dataset", toAasEnvironment(r.data.environment))
  if (env === null) return unavailable()
  const dataset = toDataset(r.data)
  return ok({ id, name: dataset.name, versions: dataset.versions, env })
}
