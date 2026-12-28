// 출처: develop 535096b frontend/lib/registry/catalog-adapter.ts 에서 옮김 · 바꾼 줄: import 둘(타입은 @/lib/data-source/contract 에서, NO_METRIC 은 이 파일에 둠)
// 순수 함수. 읽기 길의 진짜 줄 → 9월 판 화면 부품이 읽는 꼴(Model · Dataset · AssetPair). 9월 부품은 이 꼴만 안다.
// 원칙: 진짜 자료에 없는 칸은 지어내지 않는다 — 글은 「—」, 숫자는 성능이면 NaN(→ 「수치 없음」), 목록은 빈 목록, 건수 · 분포는 비운다.
// △ = 다른 칸에서 유추한 것 · ▽ = 형이 꼭 한 값을 요구해 중립값을 둔 것. 칸 대응표는 docs/0129-결과.
import type { Dataset, DataType, Model, AssetPair, TaskType, VersionEntry, PairValidation, Framework } from "@/lib/registry-data"
import type { AasEnvironment, Submodel } from "@/lib/aas/aas-types"

import { datasetEntryId, modelEntryId, pairEntryId } from "./catalog-ids"
import { datasetNameText } from "./dataset-name"
import { representativeVersionId } from "./model-links"
import type { CatalogDataset, CatalogDatasetDetail, CatalogModel, CatalogModelDetail, CatalogPairLine } from "./catalog-types"

/** 지표가 없을 때 develop 이 넣는 글(registry-data.ts 에서 옮김). 실제 어댑터는 이 값을 null 로 바꿔 화면에 넘긴다. */
export const NO_METRIC = "수치 없음"
export const NONE = "—"
export const RATIO_METRICS = new Set(["accuracy", "precision", "recall", "f1", "roc_auc", "auc"]) // 0~1 비율 → 9월 화면의 % 로

// 서비스는 세계 표준시로 준다. 앞 열 글자만 자르면 오전 9시 전 것이 하루 이르다 — 어디서 그리든 우리 날짜(UTC+9)로 바꾼다. 시간대가 안 적힌 글은 그대로 자른다.
const KST_MS = 9 * 60 * 60 * 1000
const dateOf = (iso: string | null): string => {
  if (!iso) return NONE
  const at = /T.*(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? Date.parse(iso) : Number.NaN
  return Number.isNaN(at) ? iso.slice(0, 10) : new Date(at + KST_MS).toISOString().slice(0, 10)
}
const percent = (x: number | undefined): number => (x === undefined ? NaN : Math.round(x * 1000) / 10)

/** 작업 이름. 알려진 낱말만 9월 이름으로 옮기고 나머지는 그대로(없으면 「기타」). */
export function taskOf(taskType: string | null): TaskType {
  const t = (taskType ?? "").toLowerCase()
  if (/regress/.test(t)) return "Regression"
  if (/classif/.test(t)) return "Classification"
  if (/detect/.test(t)) return t.includes("anomal") ? "Anomaly Detection" : "Object Detection"
  if (/segment/.test(t)) return "Segmentation"
  if (/ocr/.test(t)) return "OCR"
  if (/anomal/.test(t)) return "Anomaly Detection"
  if (/forecast/.test(t)) return "Forecasting"
  if (/optimi[sz]/.test(t)) return "Optimization"
  return "기타"
}

const MODALITY: Record<string, DataType> = { tabular: "정형 데이터", image: "이미지", audio: "오디오", text: "텍스트", video: "비디오", timeseries: "시계열" }
const FILE_FORMAT: Record<string, DataType> = { csv: "정형 데이터", parquet: "정형 데이터", json: "텍스트", txt: "텍스트", jpg: "이미지", png: "이미지" }
// △ 서빙 명세의 modality · 파일 형식에서 유추. 둘 다 없으면 ▽ 「정형 데이터」(형이 꼭 한 값을 요구한다)
const dataTypeOf = (modality: string | null, format: string | null): DataType =>
  (modality && MODALITY[modality]) || (format && FILE_FORMAT[format.toLowerCase()]) || "정형 데이터"

const MODEL_THUMBNAILS: Partial<Record<TaskType, string>> = {
  "Anomaly Detection": "anomaly-detection",
  Classification: "classification",
  "Object Detection": "object-detection",
  OCR: "ocr",
  Regression: "regression",
  Segmentation: "segmentation",
}

const DATASET_THUMBNAIL_FORMATS = {
  tabular: /^(csv|tsv|xls|xlsx|parquet|tabular|표)$/,
  image: /^(png|jpg|jpeg|bmp|gif|tif|tiff|webp|image)$/,
  audio: /^(wav|flac|mp3|aac|ogg|audio)$/,
  video: /^(mp4|avi|mov|mkv|webm|video)$/,
  text: /^(txt|md|pdf|doc|docx|json|jsonl|xml|yaml|yml|text)$/,
}

function datasetThumbnail(dataset: CatalogDataset): string {
  const format = dataset.file_format || dataset.storage_path?.split(/[?#]/)[0].split(".").pop() || ""
  const tokens = format.toLowerCase().split(/[^a-z0-9가-힣]+/).filter(Boolean)
  const category = Object.entries(DATASET_THUMBNAIL_FORMATS).find(
    ([, pattern]) => tokens.some((token) => pattern.test(token)),
  )?.[0] ?? ((dataset.columns ?? 0) > 0 || dataset.feature_columns?.length ? "tabular" : "other")
  return `/images/aiworks-thumbnails/dataset/${category}.png`
}

function validationOf(state: string | null): PairValidation {
  if (state === "ready") return "Validated" // △ 서빙 명세가 「준비 끝」이라는 뜻 — 9월의 「AAS 검증」과 같은 말은 아니다
  return state ? "Warnings" : "Unvalidated"
}

/** 정한 순서의 값만 「 · 」 로 잇는다. 하나도 없으면 「—」. */
function joinValues(values: Record<string, string> | undefined, keys: string[]): string {
  const v = values ?? {}
  return keys.map((k) => v[k]).filter(Boolean).join(" · ") || NONE
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let x = n / 1024
  let i = 0
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024
    i++
  }
  return `${x.toFixed(x < 10 ? 1 : 0)} ${units[i]}`
}

function metricsArray(metrics: Record<string, number>): { name: string; value: number }[] {
  return Object.entries(metrics).map(([name, x]) => ({ name, value: RATIO_METRICS.has(name) ? percent(x) : x }))
}

function versionEntries(versions: { version: string; created_at: string | null; algorithm: string | null }[]): VersionEntry[] {
  return versions.map((v) => ({ version: v.version, date: dateOf(v.created_at), author: NONE, changes: v.algorithm ?? NONE }))
}

/** 목록용: 모델 한 줄. 상세용(versions 가 있는 줄)이면 판 목록을 싣는다. 줄 번호는 대표 버전의 번호다(.map(toModel) 로 써도 된다). */
export const toModel = (m: CatalogModel | CatalogModelDetail): Model => toModelAt(m, representativeVersionId(m))

// 최신순이 하루 단위가 아니라 시각까지 가르도록(같은 날 여럿 등록해도 순서가 맞게 · 0171 걷기 ②-15 · 관제 11-28 04:5x)
function timeOf(iso: string | null | undefined): { sortTime?: number } {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? { sortTime: t } : {}
}

/** 줄 번호를 고른 버전 번호로 지은 모델 줄 — 상세 /models/reg-N 이 N 번 버전을 고른 채로 쓴다. */
export function toModelAt(m: CatalogModel | CatalogModelDetail, versionId: number): Model {
  const id = modelEntryId(versionId)
  const framework = (m.framework ?? NONE) as Framework // ▽ 9월 형은 네 값이지만 진짜 프레임워크 이름(scikit-learn · CatBoost …)을 그대로 둔다
  const latest = m.latest_version
  const versions = "versions" in m
    ? versionEntries(m.versions)
    : latest ? versionEntries([{ version: latest.version, created_at: latest.created_at, algorithm: m.algorithm }]) : []
  const task = taskOf(m.task_type)
  const x = m.metrics
  const inFields = m.input_fields ?? []
  const outFields = m.output_fields ?? []
  const file = m.model_file ?? null
  return {
    id,
    name: m.name,
    task,
    dataType: dataTypeOf(m.serving?.modality ?? null, null),
    industry: "기타", // ▽ 산업 칸이 DB 에 없다
    version: latest?.version ?? NONE,
    framework,
    accuracy: percent(x.accuracy),
    precision: percent(x.precision),
    recall: percent(x.recall),
    f1: percent(x.f1),
    metricsMeasured: Object.keys(x).length > 0,
    trainUseCount: m.train_use_count ?? 0,
    inputDescriptions: (m.input_notes ?? []).map(describedPart),
    outputDescriptions: m.output_notes.map(describedPart),
    ...timeOf(latest?.created_at),
    datasetId: m.dataset ? datasetEntryId(m.dataset.ai_dataset_id) : "",
    description: m.description ?? "",
    input: m.input_features.join(", "),
    output: m.output_notes.join(" / "),
    outputFormat: "",
    outputItems: outFields.map((f) => f.name),
    outputDescription: m.output_notes.join(" / "),
    supportedEnv: [],
    purpose: "",
    application: ("application" in m && m.application) || NONE,
    mainFunction: ("main_function" in m && m.main_function) || NONE,
    expectedEffect: ("expected_effect" in m && m.expected_effect) || NONE,
    image: `/images/aiworks-thumbnails/model/${/forecast|예측/i.test(m.task_type ?? "") ? "forecasting" : MODEL_THUMBNAILS[task] ?? "other"}.png`,
    resultImage: "",
    resultType: "Before / After", // ▽ 형이 꼭 한 값을 요구한다. 결과 그림이 없으니(resultImage "") 화면에 나오지 않는다
    tags: m.tags,
    featured: false,
    metrics: metricsArray(x),
    inputs: inFields.length
      ? inFields.map((f) => ({ name: f.name, type: m.input_kind ?? NONE, shape: f.size ?? NONE, description: f.description ?? NONE }))
      : m.input_features.map((name) => ({ name, type: m.input_kind ?? NONE, shape: NONE, description: NONE })),
    outputs: outFields.length
      ? outFields.map((f) => ({ name: f.name, type: NONE, shape: f.size ?? NONE, description: f.description ?? NONE }))
      : m.output_notes.map((name) => ({ name, type: NONE, shape: NONE, description: NONE })),
    tree: { id, name: m.name, stage: "Model", framework, size: file?.size_bytes != null ? formatBytes(file.size_bytes) : NONE, createdAt: dateOf(m.created_at), runtime: NONE, description: m.algorithm ?? NONE },
    flow: [],
    relatedModelIds: [],
    deployments: [],
    versions,
    modelFileExtension: m.file_extension ?? NONE,
    storagePath: file ? `s3://${file.bucket}/${file.key}` : NONE,
    programLanguage: m.program_language ?? NONE,
    architecture: m.algorithm ?? NONE,
    hyperparameters: (m.hyperparameters ?? []).map((h) => ({ label: h.name, value: h.value })),
    ...(m.learning_kind ? { learningKind: m.learning_kind } : {}),
    ...(file?.size_bytes != null ? { modelFileSize: file.size_bytes } : {}),
  }
}

export function toDataset(d: CatalogDataset | CatalogDatasetDetail): Dataset {
  const id = datasetEntryId(d.ai_dataset_id)
  const task = taskOf(d.task_type)
  const format = d.file_format
  const sp = d.split
  const sizes: [number, number, number] | null =
    sp && sp.train !== null && sp.val !== null && sp.test !== null ? [sp.train, sp.val, sp.test] : null
  const versions = "versions" in d
    ? d.versions.map((v) => ({ version: v.version, date: dateOf(v.created_at), author: NONE, changes: v.records !== null ? `${v.records.toLocaleString("ko-KR")}행` : NONE }))
    : d.version ? [{ version: d.version.version, date: dateOf(d.version.created_at), author: NONE, changes: NONE }] : []
  return {
    id,
    name: datasetNameText(d.name), // 화면에 보이는 이름만 바꾼다 — 「Null」 같은 빈 자리 글은 「이름 없음(AAS 값 …)」
    version: d.version?.version ?? NONE,
    description: d.description ?? d.source ?? "",
    createdAt: dateOf(d.created_at),
    license: licenseText(d.license) ?? d.source_license ?? NONE,
    totalSamples: d.records !== null ? d.records.toLocaleString("ko-KR") : NONE,
    classCount: d.label_classes.length,
    labelType: d.label_classes.length ? "Classification" : d.target ?? NONE,
    synthetic: d.synthetic ? !/^real$/i.test(d.synthetic) : false, // AAS SyntheticData 「Real」 이면 아님. 없으면 ▽ 아님
    labeled: d.labeled === true,
    splitRatio: d.split?.ratio ?? [0, 0, 0], // 없으면 [0,0,0] — 상세는 이때 분할 칸을 「—」로 둔다
    ...(sizes ? { splitSizes: sizes } : {}),
    ...(d.feature_columns?.length ? { featureColumns: d.feature_columns } : {}),
    ...(d.target ? { target: d.target } : {}),
    ...(d.collection_period ? { collectionPeriod: d.collection_period } : {}),
    ...(d.label_description ? { labelDescription: d.label_description } : {}),
    ...(d.synthetic ? { syntheticNote: d.synthetic } : {}),
    tags: d.tags,
    image: datasetThumbnail(d),
    task,
    industry: "기타", // ▽
    dataType: dataTypeOf(null, format),
    columns: [],
    distribution: [],
    storage: {
      type: d.storage_path ? "AAS 저장 경로" : NONE,
      basePath: d.storage_path ?? NONE,
      uri: NONE,
      fileType: format ? format.toUpperCase() : NONE,
      annotationFile: d.annotation_file ?? NONE,
      annotationFormat: d.annotation_file ? (d.annotation_file.split(".").pop() ?? NONE).toUpperCase() : NONE,
    },
    directoryStructure: [],
    preprocessing: [],
    traceability: {
      contactOrg: d.contact.Company ?? NONE,
      department: d.contact.Department ?? NONE,
      contactPerson: d.contact.NameOfContact ?? NONE,
      email: d.contact.Email ?? NONE,
      dataCollector: joinValues(d.collector, ["CollectorName", "CollectorType", "Manufacturer", "SamplingRate", "Location"]),
      environmentConditions: joinValues(d.environment_conditions, ["IndustryDomain", "ApplicationEnvironment", "ProcessType", "EquipmentType"]),
      additionalInfo:
        [d.source, d.attribution, d.collection_period ? `수집 기간 ${d.collection_period}` : null].filter(Boolean).join(" · ") || NONE,
    },
    validation: { semanticIdValid: false, registryStatus: "검증 대기", missingFields: [] }, // ▽ 검증 칸 없음 — 상세는 진짜 줄이면 이 칸을 「—」로 둔다
    quality: [],
    sampleImages: [],
    versions,
    downloads: 0,
    stars: 0,
  }
}

/** ai_dataset.license 에는 등록 화면의 공개 범위(public · private)가 들어간다 — 그 값이면 라이선스로 보이지 않고 AAS 라이선스로 넘긴다. */
function licenseText(value: string | null): string | null {
  return value === "public" || value === "private" ? null : value
}

/** 상세 /models/reg-N: 그 버전이 속한 모델 줄(번호 reg-N)과 고른 버전. 판 목록에 N 이 없으면 label 은 null. */
export function modelAtVersion(d: CatalogModelDetail, versionId: number): { model: Model; selected: { versionId: number; label: string | null } } {
  const hit = d.versions.find((v) => v.ai_model_version_id === versionId)
  return { model: toModelAt(d, versionId), selected: { versionId, label: hit?.version ?? null } }
}

/** 모델 대표 성능 하나(짝 카드 · 모델 카드가 같이 쓴다). 수치가 없으면 value 가 NO_METRIC. */
/** 「CU: Copper-related process variable」 → 「Copper-related process variable」. 콜론이 없으면 글 전체. */
function describedPart(note: string): string {
  const at = note.indexOf(":")
  return at > 0 && note.slice(at + 1).trim() ? note.slice(at + 1).trim() : note.trim()
}

export function pairMetric(m: Model): { label: string; value: string } {
  const pick = (name: string, label: string, digits = 3) => {
    const found = m.metrics.find((x) => x.name.toLowerCase() === name.toLowerCase())
    if (!found || !Number.isFinite(found.value)) return null
    return { label, value: (RATIO_METRICS.has(name) ? found.value / 100 : found.value).toFixed(digits) }
  }
  return pick("accuracy", "Accuracy") ?? pick("roc_auc", "ROC-AUC") ?? pick("r2", "R²") ?? pick("rmse", "RMSE") ?? pick("mae", "MAE") ?? pick("mape(%)", "MAPE(%)", 2) ?? { label: "성능", value: NO_METRIC }
}

/** 짝 한 줄 + 그 모델 · 데이터셋(이미 옮긴 것). 모델 · 데이터셋 줄을 못 찾으면 null(짝 카드를 그리지 않는다). */
/** 짝의 공개 범위: 모델 · 데이터셋의 license(등록 화면 공개 범위 public · private). 둘 다 public 일 때만 공개, 하나라도 모르면 가장 좁게(비공개). */
export function pairAccess(modelLicense: string | null, datasetLicense: string | null): AssetPair["access"] {
  return modelLicense === "public" && datasetLicense === "public" ? "Public" : "Private"
}

export function toAssetPair(
  line: CatalogPairLine,
  model: Model,
  dataset: Dataset,
  servingState: string | null,
  access: AssetPair["access"] = "Private",
): AssetPair {
  const validation = validationOf(servingState)
  return {
    id: pairEntryId(line.aas_composition_id),
    version: line.aas_version_label ?? model.version,
    title: `${dataset.name} → ${model.name}`,
    description: model.description,
    dataset,
    model,
    task: model.task,
    framework: model.framework,
    license: dataset.license,
    access,
    validation,
    downloadable: false,
    metric: pairMetric(model),
    downloads: 0,
    stars: 0,
    tags: Array.from(new Set([...model.tags, ...dataset.tags])),
  }
}

/** 목록 세 개 → 짝 카드 줄. 모델 · 데이터셋을 못 찾는 짝(예: 미정 데이터셋)은 뺀다. */
export function toAssetPairs(lines: CatalogPairLine[], models: CatalogModel[], datasets: CatalogDataset[]): AssetPair[] {
  const modelBy = new Map(models.map((m) => [m.ai_model_id, m]))
  const datasetBy = new Map(datasets.map((d) => [d.ai_dataset_id, d]))
  const out: AssetPair[] = []
  for (const line of lines) {
    const m = modelBy.get(line.ai_model_id)
    const d = datasetBy.get(line.ai_dataset_id)
    if (m && d) out.push(toAssetPair(line, toModel(m), toDataset(d), m.serving?.readiness_state ?? null, pairAccess(m.license, d.license)))
  }
  return out
}

/* ------------------------------------------------------------------ */
/* AAS 보기 — 짝에 저장된 AAS(셸 · 서브모델)를 옛 트리 뷰어가 읽는 꼴로                            */
/* ------------------------------------------------------------------ */

/** 응답의 environment(unknown)가 AAS 환경 꼴(세 목록)이면 그대로, 아니면 null. 모양을 고치지 않는다. */
export function toAasEnvironment(env: unknown): AasEnvironment | null {
  if (!env || typeof env !== "object" || Array.isArray(env)) return null
  const e = env as Record<string, unknown>
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  return {
    assetAdministrationShells: list(e.assetAdministrationShells),
    submodels: list(e.submodels),
    conceptDescriptions: list(e.conceptDescriptions),
  } as AasEnvironment
}

// △ 데이터셋 서브모델 = idShort · id · 의미 id 에 「dataset」 이 든 것. 짝의 AAS 하나에 모델 명판과 데이터셋이 같이 들어 있다.
const isDatasetSubmodel = (sm: Submodel): boolean =>
  /dataset/i.test(`${sm.idShort ?? ""} ${sm.id ?? ""} ${sm.semanticId?.keys?.map((k) => k.value ?? "").join(" ") ?? ""}`)

/** 모델 보기 = 데이터셋 서브모델을 뺀 것, 데이터셋 보기 = 데이터셋 서브모델만. 셸 · 개념 설명은 둘 다 그대로. 가를 수 없으면(한쪽이 비면) 전체. */
export function aasEnvironmentFor(kind: "model" | "dataset", env: AasEnvironment | null): AasEnvironment | null {
  if (!env) return null
  const all = env.submodels ?? []
  const dataset = all.filter(isDatasetSubmodel)
  const mine = kind === "dataset" ? dataset : all.filter((sm) => !isDatasetSubmodel(sm))
  return dataset.length === 0 || mine.length === 0 ? env : { ...env, submodels: mine }
}

/** 데이터셋 줄을 못 읽었을 때(예: 미정 데이터셋) 짝 줄의 이름만으로 만든 빈 데이터셋 줄. 다른 칸은 모두 비었다. */
export function datasetFromPairLine(line: CatalogPairLine): CatalogDataset {
  return {
    ai_dataset_id: line.ai_dataset_id, name: line.dataset_name, task_type: null, license: null, description: null, tags: [], created_at: null,
    product_aas_identifier: null, version_count: 0, pair_count: 0, version: null, records: null, columns: null, file_size_bytes: null,
    file_format: null, labeled: null, label_classes: [], target: null, source: null, source_license: null, source_version: null, attribution: null, contact: {},
  }
}
