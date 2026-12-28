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
} from "./sample-registry-data"
import {
  nextVersion,
} from "@/lib/training-data"
import { HUB_INSTANCES, INITIAL_STATES } from "@/lib/works/hub-instances"
import { sampleRegister, sampleRegistration } from "./sample-registrations"

import { tabularHubRow } from "./sample-hub-tabular"
import { sampleImageResult, sampleSeriesDemo, sampleTableIds, sampleTableModels, sampleTablePage } from "./sample-inference"
import { SAMPLE_RUN_ID, SAMPLE_TRAIN_FRAMEWORK, SAMPLE_TRAIN_MODEL_ID, sampleTrainInfo, sampleTrainRegister, sampleTrainReplay, sampleTrainRun } from "./sample-training"
import { SAMPLE_FIELDS } from "./fields"
import { sampleAdmin, sampleDatasetName, sampleFiles, sampleInference, sampleReview } from "./sample-catalog-rows"

import type {
  AasStatus,
  AdminRow,
  Dataset,
  DataSource,
  HubAnswer,
  HubEnvironment,
  HubInstance,
  HubItem,
  HubList,
  Loaded,
  Model,
  ShownPair,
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
  const { sizeInformation: size, ...fields } = d
  const rest = { ...fields, ...sampleDatasetName(d) }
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

// 셸의 참조와 하위 모델의 id · modelType 이 있어야 트리(parseAasTree)가 하위 모델을 셸 아래에 그린다.
const submodel = (hubId: string, idShort: string, submodelElements: ReturnType<typeof property>[]) => ({
  modelType: "Submodel",
  id: `${hubId}:${idShort}`,
  idShort,
  submodelElements,
})

const hubRows: { item: HubItem; detail: HubEnvironment }[] = HUB_INSTANCES.map((inst, index) => {
  const submodels = [
    submodel(inst.hubId, "SampleImported", Object.entries(inst.imported).map(([key, value]) => property(key, value))),
    submodel(inst.hubId, "SampleMeta", inst.meta.map((m, i) => property(`meta${i + 1}`, m.value, m.label))),
  ]
  const environment = {
    assetAdministrationShells: [
      {
        id: inst.hubId,
        idShort: inst.id,
        submodels: submodels.map((sm) => ({ type: "ModelReference", keys: [{ type: "Submodel", value: sm.id }] })),
      },
    ],
    submodels,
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

hubRows.push(tabularHubRow(hubRows.length + 1))

// 등록 첫 단계의 상태를 견본 모드에서 보는 낱말. 찾기 칸에 그대로 치면 그 상태의 줄 하나(또는 오류)가 나온다.
// 치기 전 목록에는 없다. 맞는 것이 없는 낱말(예: zzz)은 그냥 「비었음」 이다.
const HUB_LIST_ERROR_WORD = "오류"
const sampleHubError = { state: "error", error: { status: 503, code: "sample.demo", message: "견본에서 일부러 낸 오류예요." } } as const

const firstRow = hubRows[0]
function hubDemo(
  key: number,
  word: string,
  name: string,
  change: { item?: Partial<HubItem>; waitMs?: number; answer?: HubAnswer<HubEnvironment> },
) {
  return {
    word,
    waitMs: change.waitMs ?? 0,
    item: { ...firstRow.item, instance_key: key, name, ...change.item },
    answer: change.answer ?? ok<HubEnvironment>({ ...firstRow.detail, instance_key: key }),
  }
}

const hubDemos = [
  hubDemo(9001, "느림", "견본 · 느리게 오는 항목", { waitMs: 2000 }),
  hubDemo(9002, "빈 트리", "견본 · 하위 모델이 없는 항목", {
    answer: ok<HubEnvironment>({ instance_key: 9002, deleted: false, environment: { assetAdministrationShells: [], submodels: [] } }),
  }),
  hubDemo(9003, "트리 오류", "견본 · AAS를 못 읽는 항목", { answer: sampleHubError }),
  hubDemo(9004, "너무 큼", "견본 · AAS가 너무 큰 항목", {
    answer: ok<HubEnvironment>({ instance_key: 9004, deleted: false, environment: null, environment_omitted: "too_large" }),
  }),
  hubDemo(9005, "주소 없음", "견본 · 명판에 제품 주소가 없는 항목", { item: { product_uri_missing: true } }),
  hubDemo(9006, "이미 등록", "견본 · 이미 등록된 항목", { item: { already_registered: true } }),
]

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** 서비스의 찾기와 같은 넷: 이름 · AAS 번호 · idShort, 숫자면 항목 번호. */
function hubMatches(item: HubItem, term: string) {
  if (!term) return true
  if (/^\d+$/.test(term) && item.instance_key === Number(term)) return true
  return [item.name, item.aas_identifier, item.aas_id_short].some((value) => value?.toLowerCase().includes(term))
}

function hubPage(items: HubItem[], limit: number, offset: number): Loaded<HubList> {
  return ok({
    items: items.slice(offset, offset + limit),
    total: items.length,
    total_not_deleted: hubRows.length,
    limit,
    offset,
    sync: { as_of: null, stalled: null, consecutive_failures: null, last_attempt_at: null, last_error: null, newest_hub_updated_at: null },
  })
}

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

export const sample: DataSource = {
  staticIds: async (kind) => {
    if (kind === "model") return models.map((m) => m.id)
    if (kind === "inference") return [...models.map((m) => m.id), ...sampleTableIds]
    if (kind === "dataset") return datasets.map((d) => d.id)
    if (kind === "trainRun") return [String(SAMPLE_RUN_ID)]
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
      inference: Object.fromEntries(models.map((m) => [m.id, sampleInference(m.id)])),
      fields: SAMPLE_FIELDS,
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
      inference: sampleInference(model.id),
      registered: { versionId: 0, overrides: null },
      selectedVersionId: 0,
      versionIds: [],
      datasetVersionIds: [],
      trainLineage: null,
      fields: SAMPLE_FIELDS,
      files: sampleFiles(model.id),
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
      inference: Object.fromEntries(getModelsByDataset(dataset.id).map((m) => [m.id, sampleInference(m.id)])),
      files: sampleFiles(dataset.id),
      aasEnv: null,
      versionIds: [],
      fields: SAMPLE_FIELDS,
    })
  },

  pair: async (id) => {
    const pair = getAssetPair(id)
    return ok(pair ? { pair: toPair(pair), performance: getPairPerformanceMetrics(pair), inference: sampleInference(pair.model.id), fields: SAMPLE_FIELDS } : null)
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
    const choices = [...shownModels, ...sampleTableModels(shownModels[0])]
    const tablePage = sampleTablePage(id, choices)
    if (tablePage) return ok(tablePage)
    const model = getModel(id)
    const dataset = model ? getDataset(model.datasetId) : undefined
    if (!model || !dataset) return ok(null)
    return ok({
      model: shownModel(model),
      dataset: shownDataset(dataset),
      models: choices,
      table: null,
      entry: sampleInference(model.id),
      detailHref: `/models/${model.id}`,
      demo:
        model.dataType === "시계열"
          ? { kind: "timeseries", values: sampleSeriesDemo }
          : { kind: "image", result: sampleImageResult(model.task, dataset) },
    })
  },

  myPage: async () => ok({ models: shownModels }),

  admin: async () => ok(sampleAdmin(adminRows())),
  reviewModel: async (rowId, decision) => sampleReview(adminRows(), rowId, decision),

  register: async (ask) => sampleRegister(ask),
  registration: async (versionId) => ok(sampleRegistration(versionId)),

  hub: async () => ok({ instances: HUB_INSTANCES, initialStates: INITIAL_STATES }),

  hubItems: async ({ q, limit, offset }) => {
    const word = q.trim()
    if (word === HUB_LIST_ERROR_WORD) return sampleHubError
    const demo = hubDemos.find((d) => d.word === word)
    if (demo) {
      if (demo.waitMs) await wait(demo.waitMs)
      return hubPage([demo.item], limit, offset)
    }
    const term = word.toLowerCase()
    return hubPage(hubRows.map((row) => row.item).filter((item) => hubMatches(item, term)), limit, offset)
  },

  hubEnvironment: async (instanceKey) => {
    const demo = hubDemos.find((d) => d.item.instance_key === instanceKey)
    if (demo) {
      if (demo.waitMs) await wait(demo.waitMs)
      return demo.answer
    }
    return ok(hubRows.find((row) => row.item.instance_key === instanceKey)?.detail ?? null)
  },

  training: async () => {
    const table = sampleTableModels(shownModels[0]).find((m) => m.id === SAMPLE_TRAIN_MODEL_ID)
    const choices = table ? [...shownModels, { ...table, framework: SAMPLE_TRAIN_FRAMEWORK }] : shownModels
    return ok({
      models: choices,
      datasets: shownDatasets,
      defaultModelId: FEATURED_MODEL_ID,
      info: { [SAMPLE_TRAIN_MODEL_ID]: sampleTrainInfo },
      replay: { [SAMPLE_TRAIN_MODEL_ID]: sampleTrainReplay },
      nextVersions: Object.fromEntries(choices.map((m) => [m.id, nextVersion(m.version)])),
      exampleRunId: SAMPLE_RUN_ID,
    })
  },

  trainRun: async (id) => {
    const snapshot = sampleTrainRun(id)
    return ok(snapshot ? { snapshot } : null)
  },

  trainRegister: async (jobId, draft) => {
    const done = sampleTrainRegister(jobId, draft)
    return done ? ok(done) : { state: "unavailable" }
  },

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
