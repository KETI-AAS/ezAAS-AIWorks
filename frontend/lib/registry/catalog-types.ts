// 출처: develop 535096b frontend/lib/registry/catalog-types.ts 그대로
// 목록 · 상세 읽기 길(등록 서비스 GET /catalog/...)이 주는 꼴. 서비스 catalog_view.py 와 같은 이름(snake_case)을 그대로 쓴다.
// 순수 타입 — 서버 · 브라우저 어디서나 불러온다.
import type { AnnotationFile } from "@/lib/data-source/contract"
import type { AncestryRow, TrainLineageRow } from "./train-lineage"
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
  /** 「내 데이터로 학습」에 바탕 모델로 쓰여 성공한 학습 수(옛 서비스는 안 준다) */
  train_use_count?: number
  latest_version: { ai_model_version_id: number; version: string; created_at: string | null } | null
  framework: string | null
  algorithm: string | null
  file_extension: string | null
  program_language: string | null
  metrics: Record<string, number>
  input_features: string[]
  output_notes: string[]
  /** AAS Inputs 의 Dimension 마다 Information 글(「CU: Copper-related …」) */
  input_notes?: string[]
  /** AAS 의 학습 방식(KindOfLearning) · 입력 종류(KindOfInput) */
  learning_kind?: string | null
  input_kind?: string | null
  /** AAS 입력 · 출력 Dimension 하나하나(「이름: 설명」 글을 나눈 것) */
  input_fields?: CatalogIoField[]
  output_fields?: CatalogIoField[]
  hyperparameters?: { name: string; value: string }[]
  /** 모델 판이 가리키는 RustFS 파일(storage_object) */
  model_file?: { bucket: string; key: string; file_name: string | null; size_bytes: number | null } | null
  dataset: { ai_dataset_id: number; name: string } | null
  pair: { aas_composition_id: number; aas_identifier: string | null; aas_version_label: string | null } | null
  serving: { readiness_state: string; modality: string | null; problem_type: string | null } | null
  /** 마지막 판의 준비가 실패로 끝남(준비 명세가 없어 serving 은 null 로 온다) */
  prep_failed?: boolean
}
export type CatalogIoField = { name: string; description: string | null; size: string | null }
export type CatalogPairLine = {
  aas_composition_id: number
  ai_model_id: number
  model_name: string
  ai_dataset_id: number
  dataset_name: string
  aas_identifier: string | null
  aas_version_label: string | null
  created_at: string | null
}
export type CatalogModelVersion = {
  ai_model_version_id: number
  version: string
  created_at: string | null
  metrics: Record<string, number>
  framework: string | null
  algorithm: string | null
}
export type CatalogEnvironment = {
  environment: unknown | null
  environment_omitted?: string
}
// overrides: 처음 등록한 판의 details._registry.overrides — 엔진이 어긋남을 찾은 칸을 사람이 고친 값(0152). 없으면 빈 사전.
// train_lineage · ancestry: 학습으로 생긴 버전의 계보(0272 · 서비스 lineage · ancestry 열쇠). 옛 응답이면 빈 목록.
export type CatalogModelDetail = CatalogModel &
  CatalogEnvironment & {
    versions: CatalogModelVersion[]
    pairs: CatalogPairLine[]
    overrides: Record<string, unknown>
    application?: string | null
    main_function?: string | null
    expected_effect?: string | null
    generated_summary?: string | null
    train_lineage?: TrainLineageRow[]
    ancestry?: AncestryRow[]
  }

export type CatalogDataset = {
  ai_dataset_id: number
  name: string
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
  annotation_file?: AnnotationFile | null // 상세만. 목록에는 칸이 없다
  data_category?: string | null
  /** 올린 파일에서 센 정답 열의 값별 줄 수(상세만 · 회귀이거나 세지 못했으면 칸이 없다) */
  label_counts?: { label: string; value: number }[]
}
export type CatalogDatasetVersion = {
  aid_version_id: number
  version: string
  created_at: string | null
  records: number | null
  columns: number | null
}
export type CatalogDatasetDetail = CatalogDataset & CatalogEnvironment & { versions: CatalogDatasetVersion[]; pairs: CatalogPairLine[] }

export type CatalogPairDetail = CatalogPairLine &
  CatalogEnvironment & {
    application_environment?: string | null
    usage_purpose?: string | null
    model: Omit<CatalogModelDetail, "environment" | "environment_omitted"> | null
    dataset: Omit<CatalogDatasetDetail, "environment" | "environment_omitted"> | null
  }
