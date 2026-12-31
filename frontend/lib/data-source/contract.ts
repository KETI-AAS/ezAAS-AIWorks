// 화면 자료 계약 — 타입 한 벌(카드 0311 탐색판 · 2026-12-16)
// 정본은 계약.md. 이 블록은 팀 통합판 535096b 의 export 타입을 git show 로 그대로 옮기고, 계약에서 정한 바꿈만 표시해 고쳤다(「// 계약:」 줄).
// 「// ③」 칸은 v1 운영 판 757707f 에만 있는 칸 — ③ 합침 때 실제 쪽에 생긴다. 지금 실제 쪽은 칸이 없다(absent).
import type { AasEnvironment } from "@/lib/aas/aas-types"           // 535096b:frontend/lib/aas/aas-types.ts — AAS 세 목록
import type { TrainRunReport } from "@/lib/training/report-body"      // 535096b:frontend/lib/training/report-body.ts — 근거-학습 3.5


// ---- 공통 낱말 ----
// 계약: TaskType 은 팀 통합판 7값이 정본(535096b:frontend/lib/registry-data.ts:177-185). ver2 는 5값 — 화면이 넓힌다.
export type TaskType = "Object Detection" | "Segmentation" | "Classification" | "OCR" | "Anomaly Detection" | "Regression" | "Forecasting" | "Optimization" | "기타"
// 계약: Framework 는 글. 모르는 값은 서비스 글 그대로 두고 화면 이름은 한 곳(frameworkWord 꼴)에서만 바꾼다(535096b 의 4값 타입은 옮김이 캐스트로 어김 — catalog-adapter.ts:80).
export type Framework = string
// 535096b:frontend/lib/registry-data.ts:129-149(const 배열 → 낱말 합)
export type Industry = "자동차" | "전자·반도체" | "기계·장비" | "철강·금속" | "화학·소재" | "식품" | "물류" | "에너지" | "기타"
export type DataType = "이미지" | "시계열" | "정형 데이터" | "텍스트" | "오디오" | "비디오" | "멀티모달"
// ③ 공개 범위 낱말(757707f:frontend/lib/register/visibility-word.ts) — 화면 「공개」·「비공개」 ↔ 서비스 public·private
export type Visibility = "public" | "private"


// ---- 선(wire) — 카탈로그 ----

// 535096b:frontend/lib/registry/catalog-types.ts:4-34
export type CatalogModel = {
  ai_model_id: number
  first_version_id: number
  name: string
  task_type: string | null
  license: string | null
  description: string | null
  tags: string[]
  created_at: string | null
  version_count: number
  latest_version: { ai_model_version_id: number; version: string; created_at: string | null } | null
  framework: string | null
  framework_file?: string | null // ③
  framework_source?: string | null // ③
  framework_file_checked?: boolean // ③
  framework_declared?: string | null // ③
  framework_declared_source?: string | null // ③
  algorithm: string | null
  file_extension: string | null
  program_language: string | null
  metrics: Record<string, number>
  input_features: string[]
  output_notes: string[]
  /** AAS 의 학습 방식(KindOfLearning) · 입력 종류(KindOfInput) */
  learning_kind?: string | null
  input_kind?: string | null
  /** AAS 입력 · 출력 Dimension 하나하나(「이름: 설명」 글을 나눈 것) */
  input_fields?: CatalogIoField[]
  output_fields?: CatalogIoField[]
  hyperparameters?: { name: string; value: string }[]
  /** 모델 판이 가리키는 RustFS 파일(storage_object) */
  model_file?: { bucket: string; key: string; file_name: string | null; size_bytes: number | null } | null
  dataset: { ai_dataset_id: number; name: string; title?: string /* ③ */ } | null
  pair: { aas_composition_id: number; aas_identifier: string | null; aas_version_label: string | null } | null
  serving: { readiness_state: string; modality: string | null; problem_type: string | null } | null
  visibility?: Visibility | null // ③ 목록 · 상세(팀 통합판 서비스는 상세에만 보냄)
}

// 535096b:frontend/lib/registry/catalog-types.ts:35-35
export type CatalogIoField = { name: string; description: string | null; size: string | null }

// 535096b:frontend/lib/registry/catalog-types.ts:36-45
export type CatalogPairLine = {
  aas_composition_id: number
  ai_model_id: number
  model_name: string
  ai_dataset_id: number
  dataset_name: string
  dataset_title?: string // ③
  aas_identifier: string | null
  aas_version_label: string | null
  created_at: string | null
}

// 535096b:frontend/lib/registry/catalog-types.ts:46-53
export type CatalogModelVersion = {
  ai_model_version_id: number
  version: string
  created_at: string | null
  metrics: Record<string, number>
  framework: string | null
  algorithm: string | null
}

// 535096b:frontend/lib/registry/catalog-types.ts:54-57
export type CatalogEnvironment = {
  environment: unknown | null
  environment_omitted?: string
}

// 535096b:frontend/lib/registry/catalog-types.ts:60-67
export type CatalogModelDetail = CatalogModel &
  CatalogEnvironment & {
    versions: CatalogModelVersion[]
    pairs: CatalogPairLine[]
    overrides: Record<string, unknown>
    train_lineage?: TrainLineageRow[]
    ancestry?: AncestryRow[]
  }

// 계약: 서비스가 데이터셋 상세에서 보내는 꼴(535096b:services/registry-engine/app/catalog_view.py:538-551). 535096b TS 는 string 으로 두어 늘 null(develop-고칠-것).
export type AnnotationFile = { name: string | null; format: "xlsx" | "csv" | null; size_bytes: number | null; issue: string | null; download_version_id: number | null }
// ③ 757707f:frontend/lib/registry/catalog-types.ts:124-133
export type CatalogDatasetOriginRun = { train_run_id: number; ai_model_id: number | null; model_name: string | null; ai_model_version_id: number | null }
export type CatalogDatasetOrigin = { kind: "uploaded" } | { kind: "trained"; runs: CatalogDatasetOriginRun[]; source_dataset_id: number | null }

// 535096b:frontend/lib/registry/catalog-types.ts:69-103
export type CatalogDataset = {
  ai_dataset_id: number
  name: string
  title?: string // ③
  task_type: string | null
  license: string | null
  description: string | null
  tags: string[]
  created_at: string | null
  product_aas_identifier: string | null
  version_count: number
  pair_count: number
  version: { aid_version_id: number; version: string; created_at: string | null } | null
  records: number | null
  columns: number | null
  file_size_bytes: number | null
  file_format: string | null
  labeled: boolean | null
  label_classes: string[]
  target: string | null
  source: string | null
  source_license: string | null
  source_version: string | null
  attribution: string | null
  contact: Record<string, string>
  /** AAS 에서 읽은 칸(값이 없으면 null · 빈 목록 · 빈 사전) */
  feature_columns?: string[]
  split?: { ratio: [number, number, number] | null; train: number | null; val: number | null; test: number | null } | null
  collection_period?: string | null
  storage_path?: string | null
  collector?: Record<string, string>
  environment_conditions?: Record<string, string>
  synthetic?: string | null
  label_description?: string | null
  annotation_file?: AnnotationFile | null // 계약: 객체(상세만 · 목록은 absent)
  origin?: CatalogDatasetOrigin // ③
  visibility?: Visibility | null // ③
}

// 535096b:frontend/lib/registry/catalog-types.ts:104-110
export type CatalogDatasetVersion = {
  aid_version_id: number
  version: string
  created_at: string | null
  records: number | null
  columns: number | null
}

// 535096b:frontend/lib/registry/catalog-types.ts:111-111
export type CatalogDatasetDetail = CatalogDataset & CatalogEnvironment & { versions: CatalogDatasetVersion[]; pairs: CatalogPairLine[]; visibility_differs?: boolean /* ③ */ }

// 535096b:frontend/lib/registry/catalog-types.ts:113-117
export type CatalogPairDetail = CatalogPairLine &
  CatalogEnvironment & {
    model: Omit<CatalogModelDetail, "environment" | "environment_omitted"> | null
    dataset: Omit<CatalogDatasetDetail, "environment" | "environment_omitted"> | null
  }

// 535096b:frontend/lib/registry/train-lineage.ts:14-14
export type ModelRef = { versionId: number; modelName: string | null }

// 535096b:frontend/lib/registry/train-lineage.ts:17-17
export type TrainLineageRow = { versionId: number; trainRunId: number; base: ModelRef | null }

// 535096b:frontend/lib/registry/train-lineage.ts:19-19
export type AncestryRow = { versionId: number; generation: number; root: ModelRef; broken: boolean }

// 535096b:frontend/lib/registry/train-lineage.ts:22-30
export type TrainLineage = {
  trainRunId: number
  base: ModelRef | null
  /** 세대(맨 처음 = 1). ancestry 가 없는 응답이면 null. */
  generation: number | null
  /** 맨 처음 모델 버전 — 바탕 모델과 다를 때(두 번 이상 학습)만. */
  root: ModelRef | null
  broken: boolean
}

// 535096b:frontend/lib/registry/catalog.ts:9-13
export type CatalogResult<T> =
  | { kind: "ok"; data: T }
  | { kind: "not_found" }
  | { kind: "unreachable" }
  | { kind: "error"; code: string; message: string }

// ---- 화면(screen) — ver2 부품이 받는 꼴 ----

// 535096b:frontend/lib/registry-data.ts:6-9
export interface DatasetClass {
  label: string
  value: number
}

// 535096b:frontend/lib/registry-data.ts:11-16
export interface VersionEntry {
  version: string
  date: string
  author: string
  changes: string
  framework?: string // ③
}

// 535096b:frontend/lib/registry-data.ts:18-22
export interface QualityMetric {
  label: string
  value: number
  description: string
}

// 535096b:frontend/lib/registry-data.ts:24-31
export interface DatasetStorage {
  type: string
  basePath: string
  uri: string
  fileType: string
  annotationFile: string
  annotationFormat: string
}

// 535096b:frontend/lib/registry-data.ts:33-40
export interface DatasetColumn {
  name: string
  label: string
  type: "string" | "number" | "datetime" | "image"
  description: string
  unit?: string
  required?: boolean
}

// 535096b:frontend/lib/registry-data.ts:42-54
export interface DatasetTraceability {
  contactOrg: string
  /** Team/department responsible for the dataset. */
  department: string
  /** Named point of contact. */
  contactPerson: string
  /** Contact email. */
  email: string
  dataCollector: string
  environmentConditions: string
  /** Free-form note about collection conditions. */
  additionalInfo: string
}

// 535096b:frontend/lib/registry-data.ts:56-60
export interface DatasetValidation {
  semanticIdValid: boolean
  registryStatus: "검증 완료" | "검증 대기" | "검증 실패"
  missingFields: string[]
}

// 535096b:frontend/lib/registry-data.ts:62-65
export interface ModelMetric {
  label: string
  value: number
}

// 535096b:frontend/lib/registry-data.ts:67-77
export interface TreeNode {
  id: string
  name: string
  stage: string
  framework: Framework
  size: string
  createdAt: string
  runtime: string
  description: string
  children?: TreeNode[]
}

// 535096b:frontend/lib/registry-data.ts:79-86
export interface FlowStep {
  id: string
  stage: "Dataset" | "Training" | "Model" | "Deployment"
  title: string
  subtitle: string
  detail: string
  meta: { label: string; value: string }[]
}

// ③ 757707f:frontend/lib/registry/framework-source.ts:20-28 · registry-data.ts:213-216
export type ShownFrom = "aas" | "override" | "train"
export type FrameworkNote =
  | { kind: "differs"; file: string; declared: string; declaredFrom: "aas" | "override" }
  | { kind: "not-checked"; shownFrom: ShownFrom }
  | { kind: "unknown-format"; shownFrom: ShownFrom }
export type DatasetOriginRun = { runId: number; modelEntryId: string | null; modelName: string | null }
export type DatasetOrigin = { kind: "uploaded" } | { kind: "trained"; runs: DatasetOriginRun[]; sourceDatasetId: string | null }

// 535096b:frontend/lib/registry-data.ts:88-140
export interface Model {
  id: string
  visibility?: Visibility | null // ③
  // false 면 성능 수치가 없다(DB 에서 읽은 모델 중 수치가 등록되지 않은 것). 화면은 0% 대신 「수치 없음」을 보인다
  metricsMeasured?: boolean
  // 최신순 정렬에 쓰는 시각(밀리초). DB 에서 읽은 모델에만 있다
  sortTime?: number
  name: string
  task: TaskType
  dataType: Dataset["dataType"]
  industry: Industry
  version: string
  framework: Framework
  accuracy: number
  precision: number
  recall: number
  f1: number
  datasetId: string
  description: string
  input: string
  output: string
  outputFormat: string
  outputItems: string[]
  outputDescription: string
  supportedEnv: string[]
  purpose: string
  /** 개요 요약: 적용 분야 (shared by Model Detail + AI Training card). */
  application: string
  /** 개요 요약: 주요 기능. */
  mainFunction: string
  /** 개요 요약: 기대 효과. */
  expectedEffect: string
  image: string
  resultImage: string
  resultType: "Bounding Box" | "OCR" | "Segmentation" | "Before / After"
  tags: string[]
  featured: boolean
  metrics: { name: string; value: number }[]
  inputs: { name: string; type: string; shape: string; description: string }[]
  outputs: { name: string; type: string; shape: string; description: string }[]
  tree: TreeNode
  flow: FlowStep[]
  relatedModelIds: string[]
  deployments: { env: string; date: string; status: string }[]
  versions: VersionEntry[]
  modelFileExtension: string
  frameworkNote?: FrameworkNote | null // ③
  storagePath: string
  programLanguage: string
  architecture: string
  hyperparameters: { label: string; value: string }[]
  /** 등록 모델(AAS): 학습 방식 · 모델 파일 크기(바이트). 예시 모델에는 없다. */
  learningKind?: string
  modelFileSize?: number
}

// 535096b:frontend/lib/registry-data.ts:205-247
export interface Dataset {
  id: string
  visibility?: Visibility | null // ③
  visibilityDiffers?: boolean // ③
  aasName?: string // ③
  origin?: DatasetOrigin // ③
  name: string
  version: string
  description: string
  createdAt: string
  license: string
  /** Total preprocessed sample count (derived = sum of distribution). */
  totalSamples: string
  classCount: number
  labelType: string
  synthetic: boolean
  labeled: boolean
  /** Train / Validation / Test percentage split. */
  splitRatio: [number, number, number]
  /** 등록 데이터셋(AAS): 실제 Train / Validation / Test 개수 · 입력 열 · 목표 변수 · 수집 기간 · 라벨 설명. 예시 데이터에는 없다. */
  splitSizes?: [number, number, number]
  featureColumns?: string[]
  target?: string
  collectionPeriod?: string
  labelDescription?: string
  /** AAS SyntheticData 원문(Real 등). 없으면 합성 여부를 모른다. */
  syntheticNote?: string
  tags: string[]
  image: string
  task: TaskType
  industry: Industry
  dataType: DataType
  /** Columns supplied as one inference record when trying the linked model. */
  columns: DatasetColumn[]
  distribution: DatasetClass[]
  storage: DatasetStorage
  directoryStructure: string[]
  preprocessing: string[]
  traceability: DatasetTraceability
  validation: DatasetValidation
  /** Quality of the AAS metadata description (not dataset accuracy). */
  quality: QualityMetric[]
  sampleImages: string[]
  versions: VersionEntry[]
  downloads: number
  stars: number
}

// 535096b:frontend/lib/registry-data.ts:1347-1347
export type PairAccess = "Public" | "Restricted" | "Private"

// 535096b:frontend/lib/registry-data.ts:1348-1348
export type PairValidation = "Validated" | "Warnings" | "Unvalidated"

// 535096b:frontend/lib/registry-data.ts:1350-1368
export interface AssetPair {
  id: string
  version: string
  title: string
  description: string
  dataset: Dataset
  model: Model
  task: TaskType
  framework: Framework
  license: string
  access: PairAccess
  validation: PairValidation
  downloadable: boolean
  /** Primary headline metric for the pair (task-dependent). */
  metric: { label: string; value: string }
  downloads: number
  stars: number
  tags: string[]
}

// ---- 스위치가 돌려주는 쪽 묶음(535096b 의 서버 읽기 결과 꼴) ----

// 535096b:frontend/lib/inference/readiness-reason.ts:2-5
export type InferenceEntry =
  | { state: "ready" }
  | { state: "no_contract"; missing: number; source: "aas" | "engine"; detail?: string }
  | { state: "no_binding" }

// 535096b:frontend/lib/api/registry-engine-catalog.ts:31-35
export type CatalogPairs = {
  pairs: AssetPair[]
  modelCount: number
  datasetCount: number
}

// 535096b:frontend/lib/api/registry-engine-catalog.ts:37-37
export type CatalogLoad = { ok: true; data: CatalogPairs } | { ok: false; message: string }

// 535096b:frontend/lib/api/registry-engine-catalog.ts:65-65
export type CatalogModels = { models: Model[]; datasetNames: Record<string, string> }

// 535096b:frontend/lib/api/registry-engine-catalog.ts:79-79
export type CatalogDatasets = { datasets: Dataset[]; usedBy: Record<string, number> }

// 535096b:frontend/lib/api/registry-engine-catalog.ts:94-94
export type DetailLoad<T> = { kind: "ok"; data: T } | { kind: "not_found" } | { kind: "error"; message: string }

// 535096b:frontend/lib/api/registry-engine-catalog.ts:96-114
export type CatalogModelPage = {
  model: Model
  /** 학습 데이터셋. 모델에 묶인 데이터셋이 없으면 null. */
  dataset: Dataset | null
  /** 등록할 때 저장한 원본 AAS 중 모델 쪽. 저장된 AAS 가 없으면 null. */
  aasEnv: AasEnvironment | null
  /** 추론 가능 판정(AI 엔진 서빙 명세를 읽을 수 있으면 ready). */
  inference: InferenceEntry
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

// 535096b:frontend/lib/api/registry-engine-catalog.ts:154-161
export type CatalogDatasetPage = {
  dataset: Dataset
  /** 이 데이터셋으로 쌍을 이룬 모델들(모델마다 대표 판 하나). */
  linkedModels: Model[]
  aasEnv: AasEnvironment | null
  /** 이 데이터셋의 판 번호들(저장된 데이터 파일을 찾을 때). */
  versionIds: number[]
}

// ---- Hub 항목(계약안: HubItem + AAS 트리) ----

// 535096b:frontend/lib/register/hub-client.ts:6-20
export type HubItem = {
  instance_key: number
  name: string
  aas_identifier: string | null
  aas_id_short: string | null
  asset_id: string | null
  platform: string
  updated_at: string | null
  contains: string[]
  submodel_count: number | null
  status: string | null
  deleted: boolean
  /** 명판에 URIOfTheProduct 값이 없어 마지막 「등록」 에서 거절될 줄(서비스가 등록과 같은 찾기로 셈). 옛 응답에는 없다. */
  product_uri_missing?: boolean
  /** 지금 등록하면 「이미 등록됨」 으로 거절될 줄. 서비스가 못 읽었거나 옛 응답이면 null · 없음. */
  already_registered?: boolean | null
  uploader_login?: string | null // 계약: 서비스가 보냄(535096b:services/registry-engine/app/hub_view.py:43) · 535096b TS 에 없음
}

// 535096b:frontend/lib/register/hub-client.ts:21-28
export type HubSync = {
  as_of: string | null
  stalled: boolean | null
  consecutive_failures: number | null
  last_attempt_at: string | null
  last_error: string | null
  newest_hub_updated_at: string | null
}

// 535096b:frontend/lib/register/hub-client.ts:29-38
export type HubList = {
  items: HubItem[]
  /** 목록 조건(지워지지 않음 · 검증 success · AID 와 AIMN 있음)을 지나고 찾기에 맞는 수. include_deleted 면 조건 없이 센 수. */
  total: number
  /** 거르기 전 수: Hub 에서 지워지지 않은 전체(찾기 · 조건과 상관없음). */
  total_not_deleted: number
  limit: number
  offset: number
  sync: HubSync
}

// 535096b:frontend/lib/register/hub-client.ts:39-46
export type HubEnvironment = {
  instance_key: number
  deleted: boolean
  environment: AasEnvironment | null
  environment_omitted?: string // 계약: "too_large" · 카탈로그 쪽은 "missing" · "bad_shape" 도
  /** 서브모델을 어디서 모았나: 인스턴스 행의 칸 · 그 칸이 비어 서브모델 표로 채움. */
  submodels_source?: "instance" | "submodel_table"
}

// 535096b:frontend/lib/register/hub-client.ts:95-95
export type HubQuery = { q: string; includeDeleted: boolean; limit: number; offset: number }

// ---- 등록 요청 ----

// 535096b:frontend/lib/register/inference-fields.ts:5-5
export type FieldSource = "aas" | "screen"

// 535096b:frontend/lib/register/inference-fields.ts:8-14
export type InferenceFieldsBody = {
  modality: { value: string; source: FieldSource }
  output_target: { value: string; source: FieldSource }
  output_dimensions: { value: string[]; source: FieldSource }
  problem: { value: string; source: FieldSource }
  class_values: { value: string[]; source: "screen" } // 회귀면 []. AAS 에 값 짝이 없어 늘 화면 값이다
}

// 535096b:frontend/lib/register/client.ts:6-6
export type HubAttachments = { packed: number; unmatched: number; unmatched_reasons?: Record<string, number> }

// 535096b:frontend/lib/register/client.ts:7-24
export type Registered = {
  ai_model_id: number
  ai_model_version_id: number
  aas_composition_id: number
  aas_instance_id: number
  prepare: { job_id: number; status: string } | null
  prepare_error: { code: string; status: number | null } | null
  skipped: unknown[]
  // 서비스가 AASX 를 어디서 얻었나(mirror = 서버2 사본으로 만듦 · mirror+hub = 같은 포장에 Hub 첨부를 보탬 · upload = 올린 파일)와 저장한(우리 포장) AASX 의 해시 · 크기(카드 0155).
  // 옛 응답에는 없다(옛 값 hub = Hub 에서 받음). hub_attachments 는 Hub 에 닿았을 때만(null = 닿지 않음) — 못 담은 까닭 낱말(not_in_hub_aasx · ambiguous_name)별 수가 reasons 에 있다.
  aasx_source?: "hub" | "mirror" | "mirror+hub" | "upload"
  aasx_sha256?: string
  aasx_size_bytes?: number
  hub_attachments?: HubAttachments | null
  dataset: { ai_dataset_id: number; aid_version_id: number; name: string; version: string; reused: boolean; notes: string[]; title?: string | null /* ③ */ }
  // 주소로 다시 연 결과(등록 행에서 다시 만든 꼴)면 true — 등록 요청의 응답에만 있던 값(읽기 알림 · 이미 있던 데이터셋 · 메모)은 없다(카드 0161)
  from_row?: true
}

// 535096b:frontend/lib/register/client.ts:26-29
export type RegisteredTrain = Partial<Registered> & {
  ai_model_version_id: number
  state: "created" | "resumed" | "already"
}

// 535096b:frontend/lib/register/client.ts:31-31
export type RegError = { status: number; code: string; message: string; reason?: string }

// 535096b:frontend/lib/register/client.ts:32-32
export type RegResult<T> = { ok: true; data: T } | { ok: false; error: RegError }

// 535096b:frontend/lib/register/client.ts:64-64
export type AasxSource = { hubInstanceKey: string }

// 535096b:frontend/lib/register/client.ts:67-67
export type RegisterInput = AasxSource & { modelName: string; taskType: string; pythonVersion: string; bundle: File; inferenceFields: InferenceFieldsBody; datasetTitle?: string; datasetSha256?: string
  // 계약: 서비스가 이미 받는 머리글 — 535096b 중계가 넘기지 않음(develop-고칠-것)
  modelSummary?: string; modelKeywords?: string[]; visibility?: Visibility | null; datasetDetailType?: string; baseModel?: string /* 이름 또는 "__none__" */ }

// 계약: POST /model-registrations/{v}/dataset-card 몸통(535096b:services/registry-engine/app/dataset_card.py:26-41) — 셋 다 비면 400 · 535096b 중계 길 없음
export type DatasetCardBody = { summary?: string; keywords?: string[]; visibility?: Visibility }

// 535096b:frontend/lib/register/client.ts:86-86
export type DatasetUpload = { sha256: string; sizeBytes: number; fileName: string; format: string; storageObjectId: number }

// 535096b:frontend/lib/register/client.ts:102-106
export type TrainContractSynced = {
  ai_model_version_id: number
  status: "written" | "unchanged" | "not_judged" | "skipped"
  notice: string | null
}

// ---- 추론 · 엔진 공통 ----

// 535096b:frontend/lib/deploy-engine/client.ts:11-11
export type DeployEngineOk<T> = { kind: "ok"; status: number; data: T }

// 535096b:frontend/lib/deploy-engine/client.ts:12-12
export type DeployEngineWait = { kind: "wait"; retryAfterSeconds: number; code: string; message: string }

// 535096b:frontend/lib/deploy-engine/client.ts:13-21
export type DeployEngineFail = {
  kind: "error"
  status: number
  code: string
  message: string
  retryable: boolean
  // DeployEngine 이 본문에 적어 준 문구 그대로. 없으면 null.
  deMessage: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:22-22
export type DeployEngineResult<T> = DeployEngineOk<T> | DeployEngineWait | DeployEngineFail

// 535096b:frontend/lib/deploy-engine/client.ts:25-25
export type ReadinessMissing = { what: string; fill: string }

// 535096b:frontend/lib/deploy-engine/client.ts:27-27
export type ReadinessConflict = Readonly<Record<string, unknown>>

// 535096b:frontend/lib/deploy-engine/client.ts:28-32
export type Readiness = {
  state: string
  missing: ReadinessMissing[] | null
  conflicts: Record<string, ReadinessConflict> | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:33-40
export type PrepareInfo = {
  job_id: number
  status: string
  error: unknown
  provenance?: string | null
  job_provenance?: string | null
  scan_verdict?: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:52-57
export type ReviewInfo = {
  decision: "approved" | "rejected"
  by: number | null
  at: string | null
  reason: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:59-68
export type ModelVersionStatus = {
  ai_model_version_id: number
  prepare: PrepareInfo | null
  // 확인 필요 판의 결정. 없으면(결정 전 · 확인 필요가 아님) null. 옛 DeployEngine 은 칸 자체가 없다.
  review?: ReviewInfo | null
  // 명세 행이 없으면 null. 옛 DeployEngine 은 칸 자체가 없다.
  readiness?: Readiness | null
  // error_code: failed 의 까닭. 스택이 옛 판이면 안 온다.
  serving: { state: string; desired_state: string; error_code?: string | null; changed_at: string | null }
}

// 535096b:frontend/lib/deploy-engine/client.ts:70-78
export type InputContractFeature = {
  name: string
  dtype: string
  unit?: string | null
  train_min?: number | null
  train_max?: number | null
  allowed_values?: string[] | null
  is_required?: boolean
}

// 535096b:frontend/lib/deploy-engine/client.ts:79-92
export type OutputContractItem = {
  name: string
  meaning?: string | null
  dimension?: string | null
  size?: number | null
  size_raw?: unknown
  labels?: string[] | null
  dtype?: string | null
  source?: string | null
  // 값 글 → 언어 → 이름. 타깃 줄에만 있고, 옛 판의 저장된 계약에는 열쇠 자체가 없다.
  label_names?: Record<string, Record<string, string>> | null
  // 확률 칸이 어느 값의 확률인지(값 글). 옛 판에는 열쇠가 없다.
  probability_of?: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:94-106
export type InputContractView = {
  ai_model_version_id: number
  prepared: boolean
  modality: string | null
  problem_type: string | null
  min_input_rows?: number | null
  max_input_rows?: number | null
  features?: InputContractFeature[] | null
  input_contract?: Record<string, unknown> | null
  output_contract?: { element?: string | null; outputs?: OutputContractItem[] | null } | null
  provenance: string | null
  limits?: Record<string, unknown> | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:108-108
export type ServingAccepted = { ai_model_version_id: number; state: string }

// 535096b:frontend/lib/deploy-engine/client.ts:110-110
export type JobAccepted = { job_id: number; kind: string; status: string }

// 535096b:frontend/lib/deploy-engine/client.ts:112-112
export type PredictResponse = { result_id: number; predictions: unknown[]; provenance?: string | null }

// 535096b:frontend/lib/deploy-engine/client.ts:114-121
export type PredictAccepted = {
  job_id: number
  kind: string
  status: string
  done_result_id?: number | null
  done_predictions?: unknown[] | null
  done_provenance?: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:122-139
export type JobBody = {
  job_id: number
  kind?: string
  status: string
  processed?: number | null
  total?: number | null
  // 기다리는 잡에만 오는 대략의 순번. 없을 수 있다.
  queue_position?: number | null
  // 다시 시도 칸. 옛 엔진은 없다. silent_seconds 는 엔진 시계로 잰 값이라 브라우저가 다시 재지 않는다.
  attempt?: number | null
  max_attempts?: number | null
  restarted?: boolean
  heartbeat_at?: string | null
  silent_seconds?: number | null
  error?: { code?: string; message?: string } | null
  // 성공한 잡만 값이 있다.
  provenance?: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:140-154
export type InferenceResultBody = {
  result_id: number
  ai_model_version_id?: number
  inference_job_id: number | null
  continued_by_job?: number | null
  input_row_count: number
  prediction_count: number
  predictions: unknown[] | null
  storage_object_id: number | null
  execution_ms: number | null
  created_at: string
  provenance?: string | null
  // 본문 없이 파일로만 남은 결과의 파일 정보. 본문 결과면 null, 옛 엔진은 칸이 없다.
  result_file?: InferenceResultFile | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:156-161
export type InferenceResultFile = {
  download_path: string
  size_bytes: number
  content_hash: string | null
  purged: boolean
}

// 535096b:frontend/lib/deploy-engine/client.ts:162-171
export type ResultListItem = {
  result_id: number
  inference_job_id: number | null
  continued_by_job: number | null
  input_row_count: number
  prediction_count: number
  execution_ms: number | null
  created_at: string
  provenance?: string | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:172-172
export type ResultList = { items: ResultListItem[]; next_before: number | null }

// 535096b:frontend/lib/deploy-engine/client.ts:174-181
export type InputContractLimits = {
  limits?: {
    online_max_table_bytes?: number
    job_max_input_bytes?: number
    online_max_file_bytes?: number
    job_max_file_bytes?: number
  }
}

// ---- 학습 ----

// 535096b:frontend/lib/deploy-engine/client.ts:390-397
export type TrainParam = {
  name: string
  type: "int" | "float" | "choice"
  default: number | string
  minimum?: number | null
  maximum?: number | null
  choices?: string[] | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:398-403
export type TrainAlgorithm = {
  algorithm: string
  framework: string
  problem_types: string[]
  params: TrainParam[]
}

// 535096b:frontend/lib/deploy-engine/client.ts:404-404
export type TrainMetric = { name: string; higher_is_better: boolean }

// 535096b:frontend/lib/deploy-engine/client.ts:406-410
export type TrainAlgorithmList = {
  algorithms: TrainAlgorithm[]
  metrics?: Record<string, TrainMetric[]>
  split_methods?: string[]
}

// 535096b:frontend/lib/deploy-engine/client.ts:411-430
export type TrainRunBody = {
  aas_composition_id: number
  // 꼴을 빌릴 모델 판. 화면은 이 칸 없는 학습 본문을 보내지 않는다.
  ai_model_version_id: number
  ai_ready_dataset_id: number
  algorithm: string
  hyperparameters: Record<string, number | string>
  target_name: string
  problem_type: string
  split: {
    method: string
    time_column?: string
    train_ratio: number
    valid_ratio: number
    test_ratio: number
    random_seed: number | null
  }
  requested_gpus: number
  validation: { metric: string; threshold: number } | null
}

// 535096b:frontend/lib/deploy-engine/client.ts:432-444
export type ReadyDatasetItem = {
  ai_ready_dataset_id: number
  dataset_build_id: number
  name: string | null
  version: string | null
  format: string | null
  record_count: number | null
  column_count: number | null
  // 데이터셋을 만든 빌드의 모델 판. 옛 엔진은 칸 자체가 없다(undefined) — null 은 엔진이 「없음」이라 답한 것이다.
  build_ai_model_version_id?: number | null
  size_bytes: number
  created_at: string
}

// 535096b:frontend/lib/deploy-engine/client.ts:445-445
export type ReadyDatasetPage = { items: ReadyDatasetItem[]; next_before: number | string | null }

// 535096b:frontend/lib/deploy-engine/client.ts:501-509
export type TrainContractFeature = {
  name: string
  dtype: string
  unit: string | null
  train_min: number | null
  train_max: number | null
  allowed_values: string[] | null
  is_required: boolean
}

// 535096b:frontend/lib/deploy-engine/client.ts:510-510
export type TrainContractTarget = { name: string; dtype: string | null; labels: string[] | null }

// 535096b:frontend/lib/deploy-engine/client.ts:511-522
export type TrainContractView = {
  ai_model_version_id: number
  trainable: boolean
  reason: string | null
  algorithm: string | null
  framework: string | null
  problem_type: string | null
  features: TrainContractFeature[]
  target: TrainContractTarget | null
  params: TrainParam[]
  provenance: string | null
}

// 계약: 학습 넣기 202 는 JobAccepted(535096b 는 추론 형 PredictAccepted 를 빌림 — develop-고칠-것)
export type TrainRunAccepted = JobAccepted
// 계약: 학습 기록 「만든 사용자」 = 메일 글(hub_user.login_id). 엔진이 ③ 때 줄 것 — f014306 은 번호(created_by_app_user_id)만 보냄
export type TrainRunCreator = string | null
export type { TrainRunReport }

// ---- 자료 입구 스위치(제안 — 꼴은 정하지 않음, 메서드 이름은 자료 입구를 만드는 쪽이 정함) ----
// 견본 쪽 · 실제 쪽이 같은 꼴을 돌려준다. 실제 쪽은 535096b 의 load* · hub-client · register/client 를 그대로 부른다.
// 추론 · 학습은 부름이 많아(근거-추론 · 근거-학습) 여기 넣지 않았다 — 위 타입만 쓴다.
export interface ScreenDataSource {
  listPairs(): Promise<CatalogLoad>
  listModels(): Promise<{ ok: true; data: CatalogModels } | { ok: false; message: string }>
  listDatasets(): Promise<{ ok: true; data: CatalogDatasets } | { ok: false; message: string }>
  getModel(versionId: number): Promise<DetailLoad<CatalogModelPage>>
  getDataset(datasetId: number): Promise<DetailLoad<CatalogDatasetPage>>
  listHubItems(q: HubQuery): Promise<RegResult<HubList>>
  getHubEnvironment(instanceKey: number): Promise<RegResult<HubEnvironment>>
  uploadDataset(file: File): Promise<RegResult<DatasetUpload>>
  register(input: RegisterInput): Promise<RegResult<Registered>>
  saveDatasetCard(versionId: number, body: DatasetCardBody): Promise<RegResult<{ ai_model_version_id: number; ai_dataset_id: number; status: string }>>
}

// ============================================================================
// 여기까지가 contracts/screen-data/계약-타입.md 의 ts 블록 그대로다(시험이 대조한다).
// 아래는 화면 자료 입구(lib/data-source)의 타입이다. 계약 타입 위에 선다.
// ============================================================================

import type {
  ConceptId,
  ConceptScreen,
  LibraryAsset,
  StepState,
  extracted,
  hubAccount,
  nextActions,
  selectedInstance,
  uploads,
  verificationChecks,
  verificationSummary,
} from "@/lib/concept-sample"
import type { AssetState, Group, HubInstance } from "@/lib/works/hub-instances"
import type { AasFacts, Draft, FileReads } from "@/lib/register/draft"
import type { RegisterValues } from "@/lib/register/request"
import type { PickedHub } from "@/lib/works/register-hub-pick"

export type { AssetState, ConceptId, ConceptScreen, Group, HubInstance, LibraryAsset, StepState }

/** 있음 | 아직 없음(연결 안 됨). 「그런 id 는 없음」 은 data 가 null 인 ok 다. */
export type Loaded<T> = { state: "ok"; data: T } | { state: "unavailable" }

/** Hub 물음의 답. 있음 · 아직 없음에 「못 읽음」 이 더해진다. */
export type HubAnswer<T> = Loaded<T> | { state: "error"; error: RegError }

export type MetricValue = { label: string; value: string }

/** 화면이 받는 짝. 계약 `AssetPair` 에서 출처가 없을 수 있는 셋만 null 을 더한다 — 화면은 「아직 없음」 을 그린다. */
export type ShownPair = Omit<AssetPair, "metric" | "downloads" | "stars"> & {
  metric: MetricValue | null
  downloads: number | null
  stars: number | null
}

export type Catalog = CatalogModels &
  CatalogDatasets &
  Omit<CatalogPairs, "pairs"> & {
    pairs: ShownPair[]
    /** 홈의 예시로 쓰는 모델. */
    featuredModelId: string
    inference: InferenceMap
    fields: SourceFields
  }

/** 이 출처가 진짜 값을 주는 칸인가. 고정값으로 채워 오는 칸은 값만 봐서는 가를 수 없다. false 인 칸은 화면이 그리지 않는다. 한 벌은 fields.ts. */
export type SourceFields = {
  /** 산업 분야. 「기타」 는 견본에서는 값이고 실제 쪽에서는 고정값이다. */
  industry: boolean
  /** 짝의 공개 범위. 실제 쪽의 「비공개」 는 칸이 없어 채운 고정값이다. */
  access: boolean
  /** 데이터셋의 검증 상태. 실제 쪽의 「검증 대기」 는 칸이 없어 채운 고정값이다. */
  status: boolean
  /** 모델의 「Training 사용 n회」. 이 브라우저의 localStorage 에 쌓은 견본 횟수라 서버 값이 아니다. */
  usage: boolean
  /** 체험 · 결과 예시 패널과 「데모용 예시」 안내. 견본 출처에서만 뜻이 있다. */
  demoPanels: boolean
}

/** 화면 모델 id → 추론 가능 판정. 없는 id 는 아직 모름이다. */
export type InferenceMap = Record<string, InferenceEntry>

export type ModelPageData = CatalogModelPage & {
  fields: SourceFields
  /** 저장된 파일. null 은 출처가 주지 않는다는 뜻 — 칸을 그리지 않는다. */
  files: StoredFile[] | null
  related: Model[]
  performance: MetricValue[] | null
}

export type DatasetPageData = CatalogDatasetPage & { inference: InferenceMap; files: StoredFile[] | null; fields: SourceFields }

export type PairPageData = { pair: ShownPair; performance: MetricValue[] | null; inference: InferenceEntry | null; fields: SourceFields }

// 0343: AI 엔진이 한 판을 실제로 실행하는 환경 — GET /model-versions/{판} 의 runtime 칸. 계약 블록(계약-타입.md) 밖에 둔다: 엔진 쪽 칸은 옛 엔진에 없을 수 있어 optional 이다.
// framework 는 엔진 낱말(onnx · pytorch · sklearn · catboost · xgboost · lightgbm · tensorflow · keras).
export type EngineRuntime = {
  framework: string
  framework_version: string
  python: string
  accelerator: string
}

export type InferencePageData = {
  model: Model
  /** 동료 부품(시계열 · 사진)이 입력 명세를 만들 때 읽는다. 데이터셋을 모르면 null. */
  dataset: Dataset | null
  models: Model[]
  entry: InferenceEntry
  /** 모델 상세 쪽 주소. 상세 쪽이 없는 모델이면 null. */
  detailHref: string | null
  /** 실행을 흉내 내는 동료 부품이 쓰는 견본 값. 실제 출처는 null. */
  demo: InferenceDemo | null
  /** 표 모델 갈래의 재료. 표 모델이 아니면 null. */
  table: InferenceTable | null
  /** AI 엔진이 이 모델을 실제로 실행하는 환경(0343). 옛 엔진 · 읽지 못함은 없거나 null. */
  runtime?: EngineRuntime | null
}

export type InferenceTable = {
  spec: InputContractView
  extra: InferenceTableExtra
  /** 저장해 둔 답으로 도는 견본 출처에만 있다. null 이면 실행 연결이 없다. */
  replay: InferenceReplay | null
  /** 추론을 보낼 때 몸통에 싣는 짝 번호(aas_composition_id). 실제 출처만 채운다 — 카탈로그 모델 줄의 pair. 없거나 모르면 null · 견본은 칸이 없다. */
  compositionId?: number | null
}

/** 계약 밖 — 화면이 그릴 자리는 있고 계약에 칸이 없는 것. 출처가 모르면 null · false. */
export type InferenceTableExtra = {
  /** 쪽이 열릴 때 채우는 입력 줄과 그 줄의 답. */
  baseline: { rows: Record<string, unknown>[]; answers: unknown[] | null } | null
  /** false 면 결과에 「답 대조 안 함」. */
  answerCheck: boolean
  /** 엔진 「이렇게 줄 것」: 켜는 데 걸리는 예상 초. 화면은 값이 있을 때만 보이고, 없으면 줄이 없다. */
  expectedReadySeconds: number | null
  /** 엔진 「이렇게 줄 것」: 켜는 단계 이름. 화면은 쓰지 않는다 — 단계는 추론하면서 포트 시계로 잰다. */
  stages: string[] | null
  sampleCsv: { name: string; text: string } | null
  note: string | null
}

export type InferenceReplay = {
  off: ModelVersionStatus["serving"]
  /** 켜 달라고 한 뒤 차례로 들려줄 상태. 마지막이 켜짐. */
  wake: ModelVersionStatus["serving"][]
  noAnswer: string
  answers: { rows: Record<string, unknown>[]; predictions: unknown[]; executionMs: number | null; asJob: boolean }[]
}

/**
 * 화면이 그리는 입력 칸. `description` 은 계약 밖 — 엔진 「이렇게 줄 것」 의 칸이라 아직 오지 않는다.
 */
export type ScreenFeature = InputContractFeature & { description?: string | null }

export type InferenceDemo = { kind: "timeseries"; values: SeriesDemo } | { kind: "image"; result: ImageDemoResult }

export type SeriesWave = { base: number; amp: number; period: number; fn: "sin" | "cos"; bump: number }

export type SeriesDemo = {
  ranges: Record<string, { min: number; max: number }>
  presets: { label: string; values: Record<string, number> }[]
  baselines: Record<string, { normal: number; alarm: number }>
  faultWords: Record<string, string>
  /** 가장 높게 오른 채널 → 고장 이름. when 의 채널도 같이 오르면 그 이름. */
  faultRules: {
    byChannel: Record<string, { fault: string; when?: { channel: string; above: number; fault: string } }>
    otherwise: string
  }
  waves: Record<string, SeriesWave>
  fallbackWave: SeriesWave
  /** 시간 창 결과를 흉내 낼 때 보는 채널. */
  watchChannel: string
  pasteExampleRow: string
}

export type ImageDemoResult =
  | { kind: "boxes"; boxes: { label: string; score: number; x: number; y: number; w: number; h: number }[] }
  | { kind: "mask"; regions: { label: string; areaPct: number; x: number; y: number; w: number; h: number }[] }
  | { kind: "probs"; probs: { label: string; p: number }[] }
  | { kind: "text"; lines: { text: string; confidence: number }[] }

export type MyPageData = { models: Model[] }

export type AasType = "dataset" | "model" | "pair"
export type AasStatus = "passed" | "pending" | "failed"

export type AdminRow = {
  id: string
  href: string
  name: string
  type: AasType
  task: TaskType
  version: string
  author: string
  registeredAt: string
  status: AasStatus | null
  statusSource: string
}

// ---- 계약 밖: 아래 세 꼴(저장소 객체 · 작업 목록 · 관리 화면의 확인 필요 처리)은 계약-타입.md 에 아직 없다.

/** 저장소 객체 한 줄. */
export type StoredFile = {
  name: string
  bucket: string
  key: string
  sizeBytes: number
  createdAt: string
  usedBy: string[]
}

/** 작업 목록 한 줄. */
export type AdminJob = {
  id: string
  kind: "prep" | "inference" | "train"
  status: "queued" | "preparing" | "running" | "succeeded" | "failed" | "cancelled"
  target: string
  requestedAt: string
}

/** 검토 대기 모델에 대한 결정과 그 답. */
export type ReviewDecision = { kind: "approve" } | { kind: "reject"; reason: string }
export type ReviewResult = { ok: true } | { ok: false; message: string }

export type AdminPageData = {
  rows: AdminRow[]
  /** 화면에 붙일 출처 안내. 없으면 null. */
  note: string | null
  /** null 은 이 출처에 작업 목록이 없다는 뜻. */
  jobs: AdminJob[] | null
  /** null 은 이 출처에 저장소 목록이 없다는 뜻. */
  files: StoredFile[] | null
}

export type AssetKind = "model" | "dataset"

export type AasEditData = {
  id: string
  name: string
  versions: VersionEntry[]
  env: AasEnvironment
}

export type HubData = {
  instances: HubInstance[]
  initialStates: Record<string, AssetState>
}

/**
 * 학습 화면이 모델 하나에 대해 아는 것. 계약 밖 — 물음 하나로 묶이는 것은 ③ 에서 정한다.
 */
export type TrainModelInfo = {
  contract: TrainContractView
  aasCompositionId: number
  /** 이 모델로 학습할 수 있는 데이터셋. */
  datasets: ReadyDatasetItem[]
  /** 합격 문턱에 쓸 수 있는 지표. */
  metrics: TrainMetric[]
  /** 엔진이 받는 나누는 방식(random · time_based …). 없으면 엔진 목록을 못 읽은 것 — 화면은 무작위만 낸다. */
  splitMethods?: string[]
  /** 모델 AAS 학습 설정에 적힌 처음 값(설정 이름 → 글). 없는 이름은 엔진 기본값. */
  aasParams: Record<string, string>
}

/** 학습 한 번을 화면이 그리는 만큼. null = 아직 없음. */
export type TrainRunSnapshot = {
  jobId: number
  job: JobBody
  /** 프로그램 출력 줄. null = 출처가 주지 않음. */
  logs: string[] | null
  report: TrainRunReport | null
  /** 학습에 쓴 데이터셋의 이름. 2단계에서 올린 파일이 아니다. */
  datasetName: string | null
  trainRows: number | null
  testRows: number | null
  createdBy: TrainRunCreator
  /** 저장해 둔 예시 기록이면 화면 머리에 그 말을 한다. */
  note: string | null
}

/** 저장해 둔 학습 기록. 「상태 새로 읽기」 한 번에 한 칸씩 읽는다. */
export type TrainReplay = { frames: TrainRunSnapshot[]; canceled: TrainRunSnapshot }

export type TrainRegisterDraft = { name: string; taskType: "Classification" | "Regression" }

/** 학습 결과 등록의 답. sample 이면 흉내라서 화면이 「견본」 이라고 적는다. */
export type TrainRegistration = { result: RegisteredTrain; sample: boolean }

export type TrainingData = {
  models: Model[]
  datasets: Dataset[]
  defaultModelId: string
  /** 모델 id → 학습 정보. 없는 모델은 「학습 정보 아직 없음」. */
  info: Record<string, TrainModelInfo>
  /** 모델 id → 저장해 둔 학습 기록. 없는 모델은 시작할 수 없다. */
  replay: Record<string, TrainReplay>
  /** 모델 id → 학습 기록(마이페이지)에 적는 버전 이름. */
  nextVersions: Record<string, string>
  /** 「예시 학습 기록 보기」 가 여는 학습 번호. */
  exampleRunId: number | null
}

export type TrainRunPageData = { snapshot: TrainRunSnapshot }

export type ConceptData = {
  canCompleteRegistration: boolean
  extracted: typeof extracted
  hubAccount: typeof hubAccount
  libraryAssets: LibraryAsset[]
  nextActions: typeof nextActions
  registrationBlocker: string
  selectedInstance: typeof selectedInstance
  uploads: typeof uploads
  verificationChecks: typeof verificationChecks
  verificationSummary: typeof verificationSummary
}

/** 서버 함수 · 견본이 받는 등록 물음. 파일 바이트는 싣지 않는다 — 서버 함수 몸통은 1 MB 까지라 파일은 브라우저가 중계로 올린다(RegisterSend). */
export type RegisterAsk = {
  values: RegisterValues
  datasetFile: { name: string; size: number } | null
}

/** 등록 때 브라우저가 쥔 재료. 파일 바이트를 읽는 쪽(실제 포트)만 쓰고, 서버 함수 경계를 넘지 않는다. */
export type RegisterSource = { picked: PickedHub; draft: Draft; facts: AasFacts; reads: FileReads }

/** 화면 부품이 아는 등록 보내기 한 가지. 견본 포트도 실제 포트도 이 꼴이다(lib/register/send.ts). */
export type RegisterSend = RegisterAsk & { source: RegisterSource }
export type RegisterPort = (ask: RegisterSend) => Promise<RegResult<RegistrationView>>

/** 결과 화면이 읽는 등록 한 건. */
export type RegistrationView = {
  registered: Registered
  modelName: string
  /** 엔진의 준비 판정. 아직 없으면 null. */
  readiness: Readiness | null
  visibility: "public" | "private" | null
  /** 이 등록이 대신한 앞 버전 번호. */
  supersedes: number | null
  /** 이 버전을 대신한 새 버전 번호. */
  supersededBy: number | null
  /** 등록 답의 training_dataset. 읽는 곳은 lib/register/training-dataset-line. */
  trainingDataset: unknown
  /** 화면에 붙일 출처 안내. 없으면 null. */
  note: string | null
  /** 등록 서버가 행을 숨긴 대신된 판(0343): 이름 · 데이터셋은 모르고 AI 엔진의 준비 결과만 있다. 없으면 보통 판. */
  rowHidden?: boolean
}

/** 번호로 다시 읽은 답. 그런 등록이 없으면 view 가 null. */
export type RegistrationLookup = { view: RegistrationView | null; note: string | null }

export interface DataSource {
  /** generateStaticParams 가 미리 지을 id. */
  staticIds(kind: "model" | "dataset" | "pair" | "inference" | "trainRun"): Promise<string[]>
  catalog(): Promise<Loaded<Catalog>>
  model(id: string): Promise<Loaded<ModelPageData | null>>
  dataset(id: string): Promise<Loaded<DatasetPageData | null>>
  pair(id: string): Promise<Loaded<PairPageData | null>>
  aasEdit(kind: AssetKind, id: string): Promise<Loaded<AasEditData | null>>
  /**
   * 추론 · 마이페이지는 물음이 따로다. 지금 두 화면은 결과와 기록을 화면 안에서 흉내 내므로,
   * 목록(catalog · model)을 실제로 채웠다는 이유만으로 열리면 안 된다.
   */
  inference(id: string): Promise<Loaded<InferencePageData | null>>
  myPage(): Promise<Loaded<MyPageData>>
  admin(): Promise<Loaded<AdminPageData>>
  /** 검토 대기 모델의 승인 · 거절. 이 길이 없는 출처에서는 화면이 단추를 켜지 않는다. */
  reviewModel?(rowId: string, decision: ReviewDecision): Promise<ReviewResult>
  /** 등록하기. 이 길이 없는 출처에서는 등록되지 않는다. */
  register?(ask: RegisterAsk): Promise<RegResult<RegistrationView>>
  /** 등록 결과를 버전 번호로 다시 읽기. */
  registration?(versionId: number): Promise<Loaded<RegistrationLookup>>
  /** ver2 등록 화면이 아직 읽는 견본 전용 꼴. 화면이 아래 둘로 옮겨 오면 없어진다. */
  hub(): Promise<Loaded<HubData>>
  /** 계약 꼴의 Hub 목록. */
  hubItems(query: HubQuery): Promise<HubAnswer<HubList>>
  /** 계약 꼴의 AAS 트리. 그런 번호가 없으면 data 가 null. */
  hubEnvironment(instanceKey: number): Promise<HubAnswer<HubEnvironment | null>>
  training(): Promise<Loaded<TrainingData>>
  trainRun(id: string): Promise<Loaded<TrainRunPageData | null>>
  /** 학습 결과를 새 모델로 등록. 실제 구현은 ③ (POST /api/train-runs/{잡}/registration). */
  trainRegister(jobId: number, draft: TrainRegisterDraft): Promise<Loaded<TrainRegistration>>
  concepts(): Promise<Loaded<ConceptData>>
}
