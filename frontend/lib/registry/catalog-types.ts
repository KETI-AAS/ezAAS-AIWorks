// 목록 · 상세 읽기 길(등록 서비스 GET /catalog/...)이 주는 꼴. 서비스 catalog_view.py 와 같은 이름(snake_case)을 그대로 쓴다.
// 순수 타입 — 서버 · 브라우저 어디서나 불러온다.
import type { TrainingDatasetInfo } from "@/lib/register/training-dataset-line"
import type { DatasetSummary } from "@/lib/register/dataset-summary"
import type { Visibility } from "@/lib/register/model-card"

/** 읽기 길 GET /catalog/counts — 등록 DB 의 실제 줄 수(목록의 limit 와 상관없다). */
export type CatalogCounts = { models: number; datasets: number; pairs: number }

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
  algorithm: string | null
  file_extension: string | null
  program_language: string | null
  metrics: Record<string, number>
  // "aas": metrics 가 명판 TrainingResults 에 적힌 값(우리가 잰 값이 아니다). 없거나 null 이면 그 밖.
  metrics_source?: "aas" | null
  input_features: string[]
  output_notes: string[]
  // AAS Inputs/Dimension*/Information 번호 순(0251). 값이 있을 때만
  input_notes?: string[]
  dataset: { ai_dataset_id: number; name: string } | null
  pair: { aas_composition_id: number; aas_identifier: string | null; aas_version_label: string | null } | null
  // answer_check: 기준 답 없이 올려 답은 맞대지 않은 판만 온다
  serving: { readiness_state: string; modality: string | null; problem_type: string | null; answer_check?: string } | null
  // 처음 등록한 판의 details._registry.overrides — 엔진이 어긋남을 찾은 칸을 사람이 고친 값(0152). 파서가 없으면 빈 사전으로 채운다.
  overrides?: Record<string, unknown>
  // 판마다 바탕 모델 계보(0259). 옛 응답에는 없다 — 파서가 빈 목록으로 채운다.
  ancestry?: CatalogAncestry[]
}
// 판 하나의 계보 한 줄(0259 · 서비스 catalog_view.ancestry_item). generation 1 은 뿌리(등록한 판 · 처음부터 학습한 판).
// model_name 이 null 이면 그 모델이 지워진 것. broken 이면 위 기록이 끊겨 세대는 「n대째 이상」 이다.
export type CatalogAncestry = {
  ai_model_version_id: number
  generation: number
  parent: { ai_model_version_id: number; model_name: string | null } | null
  root: { ai_model_version_id: number; model_name: string | null }
  base_model: { name: string; timestamp: string | null } | null
  from_scratch: boolean
  broken: boolean
  /** 있을 때만: 「없음」 뿌리(또는 위 판 없이 학습한 뿌리)의 자손 — 바탕은 그 뿌리 모델(base_model 은 null) */
  root_from_scratch?: boolean
}
export type CatalogPairLine = {
  aas_composition_id: number
  ai_model_id: number
  model_name: string
  ai_dataset_id: number
  dataset_name: string
  aas_identifier: string | null
  aas_version_label: string | null
  created_at: string | null
  // 모델의 마지막 남은 버전 — 관리 화면의 삭제가 부른다(0254)
  ai_model_version_id: number | null
}
// 판에 딸린 파일(0221). 모델 파일은 등록 때 올린 zip, 데이터셋 파일은 등록 때 함께 올린 학습 데이터(옛 등록에는 없다 → null).
// format: 서비스가 가른 꼴(csv · tsv · parquet · json · xlsx · zip · other). 모르는 낱말은 other 로 받는다.
export type CatalogModelFile = { name: string; size_bytes: number; sha256: string }
export type CatalogDatasetFile = CatalogModelFile & { format: string }
export type CatalogVersionFiles = { model: CatalogModelFile | null; dataset: CatalogDatasetFile | null }
export type CatalogModelVersion = {
  ai_model_version_id: number
  version: string
  created_at: string | null
  metrics: Record<string, number>
  framework: string | null
  algorithm: string | null
  // 옛 응답에는 없다 — 파서가 둘 다 null 로 채운다.
  files: CatalogVersionFiles
}
// 학습이 만든 판의 계보(0233). base 가 null 이면 원래 모델 없이 처음부터 학습한 것, model_name 이 null 이면 원래 모델이 지워진 것.
export type CatalogLineage = {
  ai_model_version_id: number
  train_run_id: number
  base: { ai_model_version_id: number; model_name: string | null } | null
  ai_ready_dataset_id: number | null
  dataset_name: string | null
  // 학습을 넣은 사용자 번호. 학습 기록 화면은 AI 엔진이 넣은 사람에게만 연다.
  trained_by: number | null
}
export type CatalogEnvironment = {
  environment: unknown | null
  environment_omitted?: string
}
export type CatalogModelDetail = CatalogModel &
  CatalogEnvironment & {
    versions: CatalogModelVersion[]
    pairs: CatalogPairLine[]
    overrides: Record<string, unknown>
    // 등록 때 올린 데이터셋 파일의 열별 [최소, 최대](0251). 값이 있을 때만
    input_ranges?: Record<string, [number, number]>
    // 학습이 만든 판만 한 줄씩. 옛 응답에는 없다 — 파서가 빈 목록으로 채운다.
    lineage: CatalogLineage[]
    // 등록 때 사람이 고른 공개 범위(표시만 · 아무것도 막지 않는다). 고르기 전에 등록한 모델은 null.
    visibility: Visibility | null
    // 등록 때 올린 데이터셋이 학습 데이터셋으로 이어지지 않은 까닭(처음 등록한 판). 이어졌거나 기록이 없으면 칸이 없다.
    training_dataset?: TrainingDatasetInfo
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
  // AAS SizeInformation/SplitRatio 글 그대로(0251). 값이 있을 때만
  split_ratio?: string
  // 올린 파일에서 읽은 건수 · 열 수 · 형식(0234). 값이 있을 때만 칸이 있다
  file_rows?: number
  file_columns?: number
  file_type?: string
}
/** 데이터셋의 대표 판에 올라온 파일(0234). uploaded_at 은 처음 올린 때. */
export type CatalogStoredFile = { name: string; size_bytes: number | null; format: string; uri: string | null; uploaded_at: string | null }
export type CatalogDatasetVersion = {
  file_name?: string
  file_size_bytes?: number
  file_rows?: number
  aid_version_id: number
  version: string
  created_at: string | null
  records: number | null
  columns: number | null
}
// visibility: 이 데이터셋에 묶인 등록 중 처음으로 데이터셋 글을 저장한 등록의 공개 범위(표시만 · 아무것도 막지 않는다). 저장한 적이 없으면 null.
// 주석 파일 줄(0258). name · size_bytes 는 등록이 파일을 담았을 때만, download_version_id 는 받을 수 있을 때만(그 판의 files/annotation).
// issue 는 읽기 알림 낱말(code-words noteWord 로 글을 만든다). format 은 등록이 내용으로 가린 꼴.
export type CatalogAnnotationFile = {
  name: string | null
  format: "xlsx" | "csv" | null
  size_bytes: number | null
  issue: string | null
  download_version_id: number | null
}

export type CatalogDatasetDetail = CatalogDataset &
  // file_summary: 올린 데이터셋 파일에서 읽은 값(0234). 없거나 옛 응답이면 칸이 없다
  CatalogEnvironment & {
    versions: CatalogDatasetVersion[]
    pairs: CatalogPairLine[]
    visibility: Visibility | null
    file_summary?: DatasetSummary
    // 아래 셋도 값이 있을 때만 칸이 생긴다: 올라온 파일 · AAS 의 수집 조건(글 값만) · AAS 에 적힌 저장 위치
    stored_file?: CatalogStoredFile
    boundary?: Record<string, string>
    aas_storage?: string
    // AAS 에 주석 파일 자리가 있을 때만(0258)
    annotation_file?: CatalogAnnotationFile
  }

export type CatalogPairDetail = CatalogPairLine &
  CatalogEnvironment & {
    model: Omit<CatalogModelDetail, "environment" | "environment_omitted"> | null
    dataset: Omit<CatalogDatasetDetail, "environment" | "environment_omitted"> | null
  }
