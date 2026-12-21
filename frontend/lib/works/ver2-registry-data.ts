// ver2 화면이 쓰는 자산 타입과 작업 종류 상수. 실제 데이터는 RegistryEngine(DB)에서 읽는다.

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

export const taskTypes = [
  "Classification",
  "Regression",
  "Forecasting",
  "Anomaly Detection",
  "Object Detection",
  "Segmentation",
  "Optimization",
  "OCR",
  "기타",
] as const

export type Industry = (typeof industries)[number]
export type DataType = (typeof dataTypes)[number]
export type TaskType =
  | "Object Detection"
  | "Segmentation"
  | "Classification"
  | "OCR"
  | "Anomaly Detection"

export const taskThumbnails: Record<TaskType, string> = {
  "Object Detection": "/images/task-thumbnails/object-detection.png",
  Classification: "/images/task-thumbnails/classification.png",
  Segmentation: "/images/task-thumbnails/segmentation.png",
  OCR: "/images/task-thumbnails/ocr.png",
  "Anomaly Detection": "/images/task-thumbnails/anomaly-detection.png",
}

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
  /** Optional values parsed from AIDataset SizeInformation and file inventory. */
  sizeInformation?: {
    completeSize?: string
    trainSize?: string
    valSize?: string
    testSize?: string
    fileCount?: number
  }
  classCount: number
  labelType: string
  synthetic: boolean
  labeled: boolean
  /** Train / Validation / Test percentage split. */
  splitRatio: [number, number, number]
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
