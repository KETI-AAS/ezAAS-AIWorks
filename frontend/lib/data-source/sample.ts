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
  type AssetPair as SampleAssetPair,
  type Dataset as SampleDataset,
  type Model as SampleModel,
} from "@/lib/registry-data"
import {
  nextVersion,
  PERFORMANCE_METRICS,
  primaryMetric,
  TRAINING_LOG_LINES,
  TRAINING_MAPPING_ROWS,
} from "@/lib/training-data"
import { HUB_INSTANCES, INITIAL_STATES } from "@/lib/works/hub-instances"

import type {
  AasStatus,
  AdminRow,
  Dataset,
  DataSource,
  HubEnvironment,
  HubInstance,
  HubItem,
  Loaded,
  Model,
  ShownPair,
  TrainingScore,
} from "./contract"

const FEATURED_MODEL_ID = "yolov8-car-inspection"

const ok = <T>(data: T): Loaded<T> => ({ state: "ok", data })

// ---- ver2 견본 꼴 → 계약 꼴. 견본 값은 견본 모듈에 그대로 있고 여기서 꼴만 옮긴다.

/** 계약에 있고 ver2 견본에 없는 필수 칸은 계약의 고정값 「—」. */
function toModel(m: SampleModel): Model {
  return { ...m, application: "—", mainFunction: "—", expectedEffect: "—" }
}

/** 「8,736장」 → 8736 */
function countOf(text: string | undefined): number | null {
  const digits = text?.replace(/[^0-9]/g, "")
  return digits ? Number(digits) : null
}

/** 계약에는 sizeInformation 이 없다. 나눈 개수 셋은 splitSizes 로 간다. */
function toDataset(d: SampleDataset): Dataset {
  const { sizeInformation: size, ...rest } = d
  const [train, val, test] = [size?.trainSize, size?.valSize, size?.testSize].map(countOf)
  if (train === null || val === null || test === null) return rest
  return { ...rest, splitSizes: [train, val, test] }
}

// id 마다 객체 하나. 짝 안의 모델 · 데이터셋도 같은 객체라 화면으로 넘길 때 두 번 실리지 않는다.
const modelById = new Map(models.map((m) => [m.id, toModel(m)]))
const datasetById = new Map(datasets.map((d) => [d.id, toDataset(d)]))
const shownModel = (m: SampleModel) => modelById.get(m.id)!
const shownDataset = (d: SampleDataset) => datasetById.get(d.id)!
const toPair = (p: SampleAssetPair): ShownPair => ({ ...p, dataset: shownDataset(p.dataset), model: shownModel(p.model) })

const shownModels = models.map(shownModel)
const shownDatasets = datasets.map(shownDataset)
const shownPairs = assetPairs.map(toPair)

// Hub 견본 → 계약 꼴(HubItem + AAS 트리). 번호는 견본 줄 차례, 출처 칸(platform)은 "sample".
// 실패 시연 · 미리 채움(failure · sample · prototype · link)은 계약에 없어 ver2 꼴에만 남는다.
const HUB_CONTAINS: Record<HubInstance["kind"], string[]> = {
  model: ["AI ModelNameplate"],
  dataset: ["AI Dataset"],
  combined: ["AI ModelNameplate", "AI Dataset"],
}

const property = (idShort: string, value: string, label?: string) => ({
  modelType: "Property",
  idShort,
  valueType: "xs:string",
  value,
  ...(label ? { description: [{ language: "ko", text: label }] } : {}),
})

const hubRows: { item: HubItem; detail: HubEnvironment }[] = HUB_INSTANCES.map((inst, index) => {
  const environment = {
    assetAdministrationShells: [{ id: inst.hubId, idShort: inst.id }],
    submodels: [
      { idShort: "SampleImported", submodelElements: Object.entries(inst.imported).map(([key, value]) => property(key, value)) },
      { idShort: "SampleMeta", submodelElements: inst.meta.map((m, i) => property(`meta${i + 1}`, m.value, m.label)) },
    ],
  }
  return {
    item: {
      instance_key: index + 1,
      name: inst.name,
      aas_identifier: inst.hubId,
      aas_id_short: inst.id,
      asset_id: null,
      platform: "sample",
      updated_at: inst.uploadedAt,
      contains: HUB_CONTAINS[inst.kind],
      submodel_count: environment.submodels.length,
      status: null,
      deleted: false,
      uploader_login: inst.imported.author,
    },
    detail: { instance_key: index + 1, deleted: false, environment },
  }
})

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

  catalog: async () =>
    ok({
      models: shownModels,
      datasets: shownDatasets,
      pairs: shownPairs,
      datasetNames: Object.fromEntries(datasets.map((d) => [d.id, d.name])),
      usedBy: Object.fromEntries(datasets.map((d) => [d.id, getModelsByDataset(d.id).length])),
      modelCount: models.length,
      datasetCount: datasets.length,
      featuredModelId: FEATURED_MODEL_ID,
    }),

  model: async (id) => {
    const model = getModel(id)
    if (!model) return ok(null)
    const pair = getAssetPair(`${model.id}--${model.datasetId}`)
    return ok({
      model: shownModel(model),
      dataset: datasetById.get(model.datasetId) ?? null,
      // 견본에는 저장된 AAS · 판 번호 · 계보가 없다.
      aasEnv: null,
      inference: { state: "ready" },
      registered: { versionId: 0, overrides: null },
      selectedVersionId: 0,
      versionIds: [],
      datasetVersionIds: [],
      trainLineage: null,
      related: getRelatedModels(model).map(shownModel),
      performance: pair
        ? getPairPerformanceMetrics(pair)
        : model.metrics.map((metric) => ({ label: metric.name, value: String(metric.value) })),
    })
  },

  dataset: async (id) => {
    const dataset = getDataset(id)
    if (!dataset) return ok(null)
    return ok({
      dataset: shownDataset(dataset),
      linkedModels: getModelsByDataset(dataset.id).map(shownModel),
      aasEnv: null,
      versionIds: [],
    })
  },

  pair: async (id) => {
    const pair = getAssetPair(id)
    return ok(pair ? { pair: toPair(pair), performance: getPairPerformanceMetrics(pair) } : null)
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
    return ok(model && dataset ? { model: shownModel(model), dataset: shownDataset(dataset), models: shownModels } : null)
  },

  myPage: async () => ok({ models: shownModels }),

  admin: async () => ok(adminRows()),

  hub: async () => ok({ instances: HUB_INSTANCES, initialStates: INITIAL_STATES }),

  hubItems: async ({ q, limit, offset }) => {
    const term = q.trim().toLowerCase()
    const matched = hubRows.map((row) => row.item).filter((item) => !term || item.name.toLowerCase().includes(term))
    return ok({
      items: matched.slice(offset, offset + limit),
      total: matched.length,
      total_not_deleted: hubRows.length,
      limit,
      offset,
      sync: { as_of: null, stalled: null, consecutive_failures: null, last_attempt_at: null, last_error: null, newest_hub_updated_at: null },
    })
  },

  hubEnvironment: async (instanceKey) => ok(hubRows.find((row) => row.item.instance_key === instanceKey)?.detail ?? null),

  training: async () =>
    ok({
      models: shownModels,
      datasets: shownDatasets,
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
