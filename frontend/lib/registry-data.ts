// 레지스트리 화면이 공유하는 자산 타입과 작업 종류 · 썸네일 상수.
// 실제 데이터는 RegistryEngine(DB)에서 읽는다(lib/registry/catalog-adapter.ts).

import type { AnnotationFile } from "@/lib/data-source/contract"

export type Framework = "PyTorch" | "TensorFlow" | "ONNX" | "TensorRT"

export interface DatasetClass {
  label: string
  value: number
}

export interface VersionEntry {
  version: string
  date: string
  author: string
  changes: string
}

export interface QualityMetric {
  label: string
  value: number
  description: string
}

export interface DatasetStorage {
  type: string
  basePath: string
  uri: string
  fileType: string
  annotationFile: string
  annotationFormat: string
}

export interface DatasetColumn {
  name: string
  label: string
  type: "string" | "number" | "datetime" | "image"
  description: string
  unit?: string
  required?: boolean
}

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

export interface DatasetValidation {
  semanticIdValid: boolean
  registryStatus: "검증 완료" | "검증 대기" | "검증 실패"
  missingFields: string[]
}

export interface ModelMetric {
  label: string
  value: number
}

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

export interface FlowStep {
  id: string
  stage: "Dataset" | "Training" | "Model" | "Deployment"
  title: string
  subtitle: string
  detail: string
  meta: { label: string; value: string }[]
}

export interface Model {
  id: string
  // false 면 성능 수치가 없다(DB 에서 읽은 모델 중 수치가 등록되지 않은 것). 화면은 0% 대신 「수치 없음」을 보인다
  metricsMeasured?: boolean
  // 최신순 정렬에 쓰는 시각(밀리초). DB 에서 읽은 모델에만 있다
  sortTime?: number
  /** 「내 데이터로 학습」에 바탕 모델로 쓰여 성공한 학습 수(다운로드 수 같은 인기 숫자). DB 에서 읽은 모델에만 있다 */
  trainUseCount?: number
  /** 목록 카드에 보일 입력 · 출력 설명(AAS 의 설명 글에서 열 이름을 뗀 것). 없으면 빈 목록 */
  inputDescriptions?: string[]
  outputDescriptions?: string[]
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
  storagePath: string
  programLanguage: string
  architecture: string
  hyperparameters: { label: string; value: string }[]
  /** 등록 모델(AAS): 학습 방식 · 모델 파일 크기(바이트). 예시 모델에는 없다. */
  learningKind?: string
  modelFileSize?: number
}

export const industries = [
  "자동차",
  "전자·반도체",
  "기계·장비",
  "철강·금속",
  "화학·소재",
  "식품",
  "물류",
  "에너지",
  "기타",
] as const

export const dataTypes = [
  "이미지",
  "시계열",
  "정형 데이터",
  "텍스트",
  "오디오",
  "비디오",
  "멀티모달",
] as const

// 선택지 목록은 브라우저로 가는 코드도 쓰므로 견본 모듈 밖에 있다. 옛 import 자리를 위해 재수출한다.
export { taskTypes } from "@/lib/works/task-types"

export type Industry = (typeof industries)[number]
export type DataType = (typeof dataTypes)[number]
export type TaskType =
  | "Object Detection"
  | "Segmentation"
  | "Classification"
  | "OCR"
  | "Anomaly Detection"
  // DB 에서 읽은 모델의 작업 종류(예시 데이터에는 없다). 전용 그림이 없어 자리표시 그림을 쓴다
  | "Regression"
  | "Forecasting"
  | "Optimization"
  | "기타"

export const taskThumbnails: Record<TaskType, string> = {
  "Object Detection": "/images/task-thumbnails/object-detection.png",
  Classification: "/images/task-thumbnails/classification.png",
  Segmentation: "/images/task-thumbnails/segmentation.png",
  OCR: "/images/task-thumbnails/ocr.png",
  "Anomaly Detection": "/images/task-thumbnails/anomaly-detection.png",
  Regression: "/placeholder.svg",
  Forecasting: "/placeholder.svg",
  Optimization: "/placeholder.svg",
  기타: "/placeholder.svg",
}

/** 성능 수치가 없을 때 보이는 글자 */
export const NO_METRIC = "수치 없음"

export function getTaskThumbnail(task: TaskType): string {
  return taskThumbnails[task]
}


export interface Dataset {
  id: string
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
  /** 등록 데이터셋 상세의 주석 파일. null = AAS 에 주석 파일 자리가 없음 · 칸 없음 = 모름(목록 · 예시). */
  annotation?: AnnotationFile | null
  /** 올린 파일에서 센 라벨별 건수(데이터셋 상세). 라벨 이름 목록(distribution)과 달리 값 글자 그대로라 꼬리표 · 라벨 수에는 쓰지 않는다. */
  labelCounts?: DatasetClass[]
  /** 등록 때 고른 데이터 카테고리 낱말 그대로. */
  dataCategory?: string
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

/* --------------------------------------------------------------------------
 * AI Asset Pairs — a 1:1 link between one AI Dataset and one AI Model.
 * Every model already references its training dataset via `datasetId`,
 * so each valid (dataset, model) reference forms one standardized pair.
 * ------------------------------------------------------------------------ */

export type PairAccess = "Public" | "Restricted" | "Private"
export type PairValidation = "Validated" | "Warnings" | "Unvalidated"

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
