/**
 * 견본 자료 어댑터. 견본 모듈을 제자리에서 감싼다.
 *
 * 견본을 위해 값을 지어내는 일(번호로 정하는 검증 상태, f1 로 만드는 ROC-AUC, 「새 버전」 점수 등)은
 * 이 파일 안에서만 일어난다. real.ts 는 이 파일을 import 하지 않는다.
 */
import { buildDatasetAasEnv, buildModelAasEnv } from "@/lib/aas/mock-aas"
import * as concept from "@/lib/concept-sample"
import {
  assetPairs,
  datasets,
  getAssetPair,
  getDataset,
  getModel,
  getModelsByDataset,
  getPairPerformanceMetrics,
  getRelatedModels,
  models,
} from "@/lib/registry-data"
import {
  nextVersion,
  PERFORMANCE_METRICS,
  primaryMetric,
  TRAINING_LOG_LINES,
  TRAINING_MAPPING_ROWS,
} from "@/lib/training-data"
import { HUB_INSTANCES, INITIAL_STATES } from "@/lib/works/hub-instances"

import type { AasStatus, AdminRow, DataSource, Loaded, TrainingScore } from "./contract"

const FEATURED_MODEL_ID = "yolov8-car-inspection"

const ok = <T>(data: T): Loaded<T> => ({ state: "ok", data })

function datasetStatus(value: string): AasStatus {
  if (value === "검증 완료") return "passed"
  if (value === "검증 실패") return "failed"
  return "pending"
}

function adminRows(): AdminRow[] {
  const datasetRows: AdminRow[] = datasets.map((d) => ({
    id: `ds-${d.id}`,
    href: `/datasets/${d.id}`,
    name: d.name,
    type: "dataset",
    task: d.task,
    version: d.version,
    author: d.traceability.contactPerson,
    registeredAt: d.createdAt,
    status: datasetStatus(d.validation.registryStatus),
    statusSource: `registryStatus: ${d.validation.registryStatus}`,
  }))
  // Models have no status field in the registry; the previous admin derived it by index.
  const modelRows: AdminRow[] = models.map((m, i) => ({
    id: `ml-${m.id}`,
    href: `/models/${m.id}`,
    name: m.name,
    type: "model",
    task: m.task,
    version: m.version,
    author: m.versions[0]?.author ?? "AI팀",
    registeredAt: m.versions[0]?.date ?? "2024-01-01",
    status: i % 3 === 0 ? "pending" : "passed",
    statusSource: "데모 값 (레지스트리에 모델 상태 필드 없음)",
  }))
  const pairRows: AdminRow[] = assetPairs.map((p) => ({
    id: `ap-${p.id}`,
    href: `/pairs/${p.id}`,
    name: p.title,
    type: "pair",
    task: p.task,
    version: p.version,
    author: p.model.versions[0]?.author ?? "AI팀",
    registeredAt: p.model.versions[0]?.date ?? "2024-01-01",
    status: p.validation === "Validated" ? "passed" : p.validation === "Unvalidated" ? "failed" : "pending",
    statusSource: `validation: ${p.validation}`,
  }))
  return [...datasetRows, ...modelRows, ...pairRows]
}

function trainingScores(): Record<string, TrainingScore> {
  return Object.fromEntries(
    models.map((model) => {
      const { label, value } = primaryMetric(model)
      const base = Number(value)
      return [model.id, { label, base, next: Math.min(0.999, base + 0.021) }]
    }),
  )
}

export const sample: DataSource = {
  staticIds: async (kind) => {
    if (kind === "model") return models.map((m) => m.id)
    if (kind === "dataset") return datasets.map((d) => d.id)
    return assetPairs.map((p) => p.id)
  },

  catalog: async () => ok({ models, datasets, pairs: assetPairs, featuredModelId: FEATURED_MODEL_ID }),

  model: async (id) => {
    const model = getModel(id)
    if (!model) return ok(null)
    const pair = getAssetPair(`${model.id}--${model.datasetId}`)
    return ok({
      model,
      dataset: getDataset(model.datasetId) ?? null,
      related: getRelatedModels(model),
      performance: pair
        ? getPairPerformanceMetrics(pair)
        : model.metrics.map((metric) => ({ label: metric.name, value: String(metric.value) })),
    })
  },

  dataset: async (id) => {
    const dataset = getDataset(id)
    return ok(dataset ? { dataset, users: getModelsByDataset(dataset.id) } : null)
  },

  pair: async (id) => {
    const pair = getAssetPair(id)
    return ok(pair ? { pair, performance: getPairPerformanceMetrics(pair) } : null)
  },

  aasEdit: async (kind, id) => {
    if (kind === "model") {
      const model = getModel(id)
      return ok(model ? { id: model.id, name: model.name, versions: model.versions, env: buildModelAasEnv(model) } : null)
    }
    const dataset = getDataset(id)
    return ok(
      dataset ? { id: dataset.id, name: dataset.name, versions: dataset.versions, env: buildDatasetAasEnv(dataset) } : null,
    )
  },

  inference: async (id) => {
    const model = getModel(id)
    const dataset = model ? getDataset(model.datasetId) : undefined
    return ok(model && dataset ? { model, dataset, models } : null)
  },

  myPage: async () => ok({ models }),

  admin: async () => ok(adminRows()),

  hub: async () => ok({ instances: HUB_INSTANCES, initialStates: INITIAL_STATES }),

  training: async () =>
    ok({
      models,
      datasets,
      defaultModelId: FEATURED_MODEL_ID,
      mappingRows: TRAINING_MAPPING_ROWS,
      logLines: TRAINING_LOG_LINES,
      performanceMetrics: PERFORMANCE_METRICS,
      scores: trainingScores(),
      nextVersions: Object.fromEntries(models.map((m) => [m.id, nextVersion(m.version)])),
    }),

  concepts: async () =>
    ok({
      canCompleteRegistration: concept.canCompleteRegistration,
      extracted: concept.extracted,
      hubAccount: concept.hubAccount,
      libraryAssets: concept.libraryAssets,
      nextActions: concept.nextActions,
      registrationBlocker: concept.registrationBlocker,
      selectedInstance: concept.selectedInstance,
      uploads: concept.uploads,
      verificationChecks: concept.verificationChecks,
      verificationSummary: concept.verificationSummary,
    }),
}
