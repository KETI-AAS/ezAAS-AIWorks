// 서버 전용. 실제 어댑터의 목록(catalog)과 모델 상세(model). RegistryEngine · DeployEngine 을 읽어 화면 꼴로 바꾼다.
// 읽기 · 응답 확인 · 화면 꼴 바꾸기는 develop 에서 옮긴 lib/registry/catalog*.ts 를 쓴다. 이 파일은 develop lib/api/registry-engine-catalog.ts 의
// loadCatalogPairs · loadCatalogModels · loadCatalogDatasets · loadCatalogModel 에 해당하는 묶음이고, 값을 지어내는 길은 뺐다. 목록의 추론 가능 판정은 목록 줄의 칸으로만 한다(inference.ts listInferenceEntry).
import type { Catalog, Dataset, InferenceEntry, Loaded, ModelPageData } from "@/lib/data-source/contract"
import { REAL_FIELDS } from "@/lib/data-source/fields"
import {
  aasEnvironmentFor,
  datasetFromPairLine,
  modelAtVersion,
  toAasEnvironment,
  toAssetPairs,
  toDataset,
  toModel,
} from "@/lib/registry/catalog-adapter"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { getCatalogDataset, getCatalogModel, listCatalogDatasets, listCatalogModels, listCatalogPairs } from "@/lib/registry/catalog"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { trainLineageFor } from "@/lib/registry/train-lineage"

import { storedFiles } from "./files"
import { inferenceEntryOf, listInferenceEntry } from "./inference"
import { ok, performanceOf, shownPair, unavailable } from "./shared"

const timeOf = (iso: string | null): number => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : -Infinity
}

/** 목록 · 짝 · 데이터셋 세 목록을 읽어 한 덩어리로. 하나라도 못 읽으면 아직 없음. 모델이 하나도 없으면 홈의 예시 모델을 정할 수 없어 아직 없음. */
export async function realCatalog(): Promise<Loaded<Catalog>> {
  const [pairs, models, datasets] = await Promise.all([listCatalogPairs(), listCatalogModels(), listCatalogDatasets()])
  if (pairs.kind !== "ok" || models.kind !== "ok" || datasets.kind !== "ok") return unavailable()
  const shownModels = models.data.map(toModel)
  const shownDatasets = datasets.data.map(toDataset)
  // 가장 최근에 등록된 모델 = 모델 줄의 created_at 이 가장 늦은 줄(같으면 서비스가 준 순서). 화면 줄 번호는 목록에 실린 것과 같다.
  const newest = models.data.reduce<(typeof models.data)[number] | null>((best, m) => (best === null || timeOf(m.created_at) > timeOf(best.created_at) ? m : best), null)
  if (newest === null) return unavailable()

  const datasetNames: Record<string, string> = {}
  models.data.forEach((m, i) => {
    if (m.dataset) datasetNames[shownModels[i].id] = datasetNameText(m.dataset.name)
  })
  // 목록 줄이 싣고 온 칸으로 판정한다(모델마다 서비스를 다시 부르지 않는다). 상세와 같은 갈래는 inference.ts 에.
  const inference: Record<string, InferenceEntry> = {}
  models.data.forEach((m, i) => {
    inference[shownModels[i].id] = listInferenceEntry(m)
  })
  const usedBy: Record<string, number> = {}
  datasets.data.forEach((d, i) => {
    usedBy[shownDatasets[i].id] = d.pair_count
  })
  return ok({
    models: shownModels,
    datasetNames,
    datasets: shownDatasets,
    usedBy,
    pairs: toAssetPairs(pairs.data, models.data, datasets.data).map(shownPair),
    modelCount: models.data.length,
    datasetCount: datasets.data.length,
    featuredModelId: toModel(newest).id,
    inference,
    fields: REAL_FIELDS,
  })
}

/** 모델 상세 /models/reg-N. 그런 번호(꼴이 아니거나 서비스에 없음)는 data 가 null 인 ok. 서비스를 읽지 못하면 아직 없음. */
export async function realModel(id: string): Promise<Loaded<ModelPageData | null>> {
  const versionId = catalogModelVersion(id)
  if (versionId === null) return ok(null)
  const r = await getCatalogModel(versionId)
  if (r.kind === "not_found") return ok(null)
  if (r.kind !== "ok") return unavailable()
  const d = r.data
  const { model } = modelAtVersion(d, versionId)

  let dataset: Dataset | null = null
  let datasetVersionIds: number[] = []
  if (d.dataset) {
    const ds = await getCatalogDataset(d.dataset.ai_dataset_id)
    if (ds.kind === "ok") {
      dataset = toDataset(ds.data)
      datasetVersionIds = ds.data.versions.map((v) => v.aid_version_id)
    } else {
      // 데이터셋 줄을 못 읽으면 쌍 줄의 이름만으로 채운다(다른 칸은 비운다).
      const line = d.pairs.find((p) => p.ai_dataset_id === d.dataset?.ai_dataset_id)
      if (line) dataset = toDataset(datasetFromPairLine(line))
    }
  }
  const versionIds = d.versions.map((v) => v.ai_model_version_id)
  const [inference, files] = await Promise.all([inferenceEntryOf(versionId), storedFiles("model_version", versionIds)])
  const picked = d.versions.find((v) => v.ai_model_version_id === versionId)
  return ok({
    model,
    dataset,
    aasEnv: aasEnvironmentFor("model", toAasEnvironment(d.environment)),
    inference,
    registered: { versionId: d.first_version_id, overrides: d.overrides },
    selectedVersionId: versionId,
    versionIds,
    datasetVersionIds,
    trainLineage: trainLineageFor(versionId, d.train_lineage ?? [], d.ancestry ?? []),
    fields: REAL_FIELDS,
    files,
    related: [], // 관련 모델을 고르는 규칙의 출처가 없다
    performance: performanceOf(picked?.metrics ?? d.metrics),
  })
}
