/**
 * 화면이 자료를 받는 꼴. 타입만 있다.
 *
 * 지금은 견본 모듈의 타입(= 화면 부품의 입력형)을 그대로 쓴다.
 * TODO(계약 나온 뒤 맞춤): API 계약이 정해지면 이 파일과 sample.ts 를 그 꼴에 맞춘다.
 */
import type { AasEnvironment } from "@/lib/aas/aas-types"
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
import type { AssetPair as SampleAssetPair, Dataset, Model, TaskType, VersionEntry } from "@/lib/registry-data"
import type { PerformanceMetric, TrainingMappingRow } from "@/lib/training-data"
import type { AssetState, Group, HubInstance } from "@/lib/works/hub-instances"

export type { AssetState, ConceptId, ConceptScreen, Dataset, Group, HubInstance, LibraryAsset, Model, StepState, TaskType }

/** 있음 | 아직 없음(연결 안 됨). 「그런 id 는 없음」 은 data 가 null 인 ok 다. */
export type Loaded<T> = { state: "ok"; data: T } | { state: "unavailable" }

export type MetricValue = { label: string; value: string }

/** 출처가 없을 수 있는 칸은 null — 화면은 「아직 없음」 을 그린다. */
export type AssetPair = Omit<SampleAssetPair, "metric" | "downloads" | "stars"> & {
  metric: MetricValue | null
  downloads: number | null
  stars: number | null
}

export type Catalog = {
  models: Model[]
  datasets: Dataset[]
  pairs: AssetPair[]
  /** 홈의 예시로 쓰는 모델. */
  featuredModelId: string
}

export type ModelPageData = {
  model: Model
  dataset: Dataset | null
  related: Model[]
  performance: MetricValue[] | null
}

export type DatasetPageData = { dataset: Dataset; users: Model[] }

export type PairPageData = { pair: AssetPair; performance: MetricValue[] | null }

export type InferencePageData = { model: Model; dataset: Dataset; models: Model[] }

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

export type TrainingScore = { label: string; base: number; next: number }

export type TrainingData = {
  models: Model[]
  datasets: Dataset[]
  defaultModelId: string
  mappingRows: TrainingMappingRow[]
  logLines: string[]
  performanceMetrics: PerformanceMetric[] | null
  /** 모델 id → 대표 점수(기존 · 새 버전). */
  scores: Record<string, TrainingScore | null>
  /** 모델 id → 학습하면 붙을 버전 이름. */
  nextVersions: Record<string, string>
}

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

export interface DataSource {
  /** generateStaticParams 가 미리 지을 id. */
  staticIds(kind: "model" | "dataset" | "pair"): Promise<string[]>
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
  admin(): Promise<Loaded<AdminRow[]>>
  hub(): Promise<Loaded<HubData>>
  training(): Promise<Loaded<TrainingData>>
  concepts(): Promise<Loaded<ConceptData>>
}
