/**
 * 서버 전용. RegistryEngine 의 목록 읽기(GET /catalog/...)로 공통 front 화면이 쓰는 쌍 목록을 만든다.
 *
 * 읽기 · 응답 확인 · 화면 꼴로 바꾸기는 connect-de 에서 가져온 lib/registry/catalog*.ts 를 그대로 쓴다.
 * 여기서는 Home · 쌍 목록 · AI Model 목록 · AI Dataset 목록 페이지가 쓰도록 묶기만 한다.
 */
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { EngineRuntime, InferenceEntry as ListEntry } from "@/lib/data-source/contract"
import { listInferenceEntry } from "@/lib/data-source/real/inference"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import type { InferenceEntry } from "@/lib/inference/readiness-reason"
import {
  aasEnvironmentFor,
  datasetFromPairLine,
  modelAtVersion,
  toAasEnvironment,
  toAssetPairs,
  toDataset,
  toModel,
} from "@/lib/registry/catalog-adapter"
import {
  getCatalogDataset,
  getCatalogModel,
  listCatalogDatasets,
  listCatalogModels,
  listCatalogPairs,
  type CatalogResult,
} from "@/lib/registry/catalog"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { loadEngineRuntime } from "@/lib/registry/engine-runtime"
import { trainLineageFor, type TrainLineage } from "@/lib/registry/train-lineage"
import type { AssetPair, Dataset, Model } from "@/lib/registry-data"

export type CatalogPairs = {
  pairs: AssetPair[]
  models: Model[]
  datasets: Dataset[]
  modelCount: number
  datasetCount: number
}

export type CatalogLoad = { ok: true; data: CatalogPairs } | { ok: false; message: string }

/** DB 의 쌍 · 모델 · 데이터셋을 읽어 화면 꼴의 쌍 목록으로 바꾼다. 서비스에 닿지 못하면 지어내지 않고 실패로 답한다. */
export async function loadCatalogPairs(): Promise<CatalogLoad> {
  const [pairs, models, datasets] = await Promise.all([listCatalogPairs(), listCatalogModels(), listCatalogDatasets()])
  for (const r of [pairs, models, datasets]) {
    if (r.kind === "unreachable") return { ok: false, message: "RegistryEngine 서비스에 연결하지 못했습니다." }
    if (r.kind === "error") return { ok: false, message: `${r.message} (${r.code})` }
  }
  if (pairs.kind !== "ok" || models.kind !== "ok" || datasets.kind !== "ok") {
    return { ok: false, message: "목록을 읽지 못했습니다." }
  }
  return {
    ok: true,
    data: {
      pairs: toAssetPairs(pairs.data, models.data, datasets.data),
      models: models.data.map(toModel),
      datasets: datasets.data.map(toDataset),
      modelCount: models.data.length,
      datasetCount: datasets.data.length,
    },
  }
}

function failure(r: CatalogResult<unknown>): string | null {
  if (r.kind === "unreachable") return "RegistryEngine 서비스에 연결하지 못했습니다."
  if (r.kind === "error") return `${r.message} (${r.code})`
  return null
}

export type CatalogModels = { models: Model[]; datasetNames: Record<string, string>; inference: Record<string, ListEntry> }

/** AI Model 목록: DB 의 모델(모델마다 대표 판 하나)과 각 모델의 학습 데이터 이름. */
export async function loadCatalogModels(): Promise<{ ok: true; data: CatalogModels } | { ok: false; message: string }> {
  const r = await listCatalogModels()
  if (r.kind !== "ok") return { ok: false, message: failure(r) ?? "목록을 읽지 못했습니다." }
  const models = r.data.map(toModel)
  const datasetNames: Record<string, string> = {}
  const inference: Record<string, ListEntry> = {}
  r.data.forEach((m, i) => {
    if (m.dataset) datasetNames[models[i].id] = datasetNameText(m.dataset.name)
    // 목록의 준비 칸은 마지막 판의 것이고 「추론해보기」는 첫 판을 연다 — 두 판이 다르면 판정하지 않는다(막지 않는다).
    if (m.latest_version?.ai_model_version_id !== m.first_version_id) return
    // 학습으로 늘어난 판은 목록에 모델 파일 칸이 없다. 엔진이 준비됐다고 하면 그 칸만으로는 막지 않는다(판정 없음).
    if (!(m.pair !== null && m.serving?.readiness_state === "ready" && m.model_file == null)) inference[models[i].id] = listInferenceEntry(m)
  })
  return { ok: true, data: { models, datasetNames, inference } }
}

export type CatalogDatasets = { datasets: Dataset[]; usedBy: Record<string, number> }

/** AI Dataset 목록: DB 의 데이터셋과 각 데이터셋이 묶인 쌍(모델) 수. */
export async function loadCatalogDatasets(): Promise<{ ok: true; data: CatalogDatasets } | { ok: false; message: string }> {
  const r = await listCatalogDatasets()
  if (r.kind !== "ok") return { ok: false, message: failure(r) ?? "목록을 읽지 못했습니다." }
  const datasets = r.data.map(toDataset)
  const usedBy: Record<string, number> = {}
  r.data.forEach((d, i) => {
    usedBy[datasets[i].id] = d.pair_count
  })
  return { ok: true, data: { datasets, usedBy } }
}

/** 상세 읽기 결과: 있음 · 없음(404) · 읽지 못함(서비스 오류 · 연결 안 됨). */
export type DetailLoad<T> = { kind: "ok"; data: T } | { kind: "not_found" } | { kind: "error"; message: string }

export type CatalogModelPage = {
  model: Model
  generatedSummary?: string | null
  /** 학습 데이터셋. 모델에 묶인 데이터셋이 없으면 null. */
  dataset: Dataset | null
  /** 등록할 때 저장한 원본 AAS 중 모델 쪽. 저장된 AAS 가 없으면 null. */
  aasEnv: AasEnvironment | null
  /** 추론 가능 판정(AI 엔진 서빙 명세를 읽을 수 있으면 ready). */
  inference: InferenceEntry
  /** AI 엔진이 이 판을 실제로 실행하는 환경(0343). 못 읽거나 옛 엔진이면 null. */
  runtime: EngineRuntime | null
  /** 등록한 첫 판 번호와 사람이 고친 값(엔진 어긋남 고치기). */
  registered: { versionId: number; overrides: unknown }
  /** 고른 판 번호. */
  selectedVersionId: number
  /** 이 모델의 모든 판 번호(저장된 묶음 파일을 찾을 때). */
  versionIds: number[]
  /** 학습 데이터셋의 판 번호들(저장된 데이터 파일을 찾을 때). */
  datasetVersionIds: number[]
  /** 고른 판이 학습으로 생긴 것이면 바탕 모델 · 학습 실행 계보(0272). 아니면 null. */
  trainLineage: TrainLineage | null
}

/** 모델 상세 /models/reg-N: 모델 버전 N 과 그 학습 데이터셋 · 원본 AAS. */
export async function loadCatalogModel(versionId: number): Promise<DetailLoad<CatalogModelPage>> {
  const r = await getCatalogModel(versionId)
  if (r.kind === "not_found") return { kind: "not_found" }
  if (r.kind !== "ok") return { kind: "error", message: failure(r) ?? "모델을 읽지 못했습니다." }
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
  const [inference, runtime] = await Promise.all([inferenceEntryFor(model.id), loadEngineRuntime(versionId)])
  return {
    kind: "ok",
    data: {
      model,
      dataset,
      generatedSummary: d.generated_summary,
      aasEnv: aasEnvironmentFor("model", toAasEnvironment(d.environment)),
      inference,
      runtime,
      registered: { versionId: d.first_version_id, overrides: d.overrides },
      selectedVersionId: versionId,
      versionIds: d.versions.map((v) => v.ai_model_version_id),
      datasetVersionIds,
      trainLineage: trainLineageFor(versionId, d.train_lineage ?? [], d.ancestry ?? []),
    },
  }
}

export type CatalogDatasetPage = {
  dataset: Dataset
  labelClasses: string[]
  labeled: boolean | null
  /** 이 데이터셋으로 쌍을 이룬 모델들(모델마다 대표 판 하나). */
  linkedModels: Model[]
  /** 이 데이터셋의 판 번호들(저장된 데이터 파일을 찾을 때). */
  versionIds: number[]
}

/** 데이터셋 상세 /datasets/regd-N: 데이터셋 N 과 이를 쓰는 모델 · 원본 AAS. */
export async function loadCatalogDataset(datasetId: number): Promise<DetailLoad<CatalogDatasetPage>> {
  const r = await getCatalogDataset(datasetId)
  if (r.kind === "not_found") return { kind: "not_found" }
  if (r.kind !== "ok") return { kind: "error", message: failure(r) ?? "데이터셋을 읽지 못했습니다." }
  const d = r.data

  const modelIds = new Set(d.pairs.map((p) => p.ai_model_id))
  let linkedModels: Model[] = []
  if (modelIds.size > 0) {
    const models = await listCatalogModels()
    if (models.kind !== "ok") return { kind: "error", message: failure(models) ?? "연결된 모델을 읽지 못했습니다." }
    linkedModels = models.data.filter((m) => modelIds.has(m.ai_model_id)).map(toModel)
  }
  return {
    kind: "ok",
    data: {
      dataset: toDataset(d),
      labelClasses: d.label_classes,
      labeled: d.labeled,
      linkedModels,
      versionIds: d.versions.map((v) => v.aid_version_id),
    },
  }
}
