// 목록 · 상세 읽기 길(등록 서비스 GET /catalog/...)이 주는 꼴. 서비스 catalog_view.py 와 같은 이름(snake_case)을 그대로 쓴다.
// 순수 타입 — 서버 · 브라우저 어디서나 불러온다.
import type { AncestryRow, TrainLineageRow } from "./train-lineage"
import type { Visibility } from "@/lib/register/visibility-word"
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
  /** 보이는 프레임워크(화면 이름) — 엔진이 모델 파일에서 읽은 값이 있으면 그것, 없으면 명판 값(0284 · catalog-parse 가 낱말을 바꾼다) */
  framework: string | null
  /** 0284: 엔진이 마지막 판의 모델 파일에서 읽은 도구(엔진 낱말 · 모르면 null) · 엔진이 그 판을 열어 봤나 · 명판 값과 그 출처. 옛 응답이면 칸 없음 */
  framework_file?: string | null
  /** 보이는 값이 어디서 왔나: file · override(옛 고침) · train(학습이 적은 값) · aas · null */
  framework_source?: string | null
  framework_file_checked?: boolean
  framework_declared?: string | null
  framework_declared_source?: string | null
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
  /** title(0296): 등록 2단계 제목 — 서비스가 주면 이름 앞에 보인다(옛 응답 · 제목 없음이면 칸 없음). name 은 저장된 이름 그대로 */
  dataset: { ai_dataset_id: number; name: string; title?: string } | null
  pair: { aas_composition_id: number; aas_identifier: string | null; aas_version_label: string | null } | null
  serving: { readiness_state: string; modality: string | null; problem_type: string | null } | null
  /** 공개 범위(0302 · 0304): 그 모델 첫 판의 값 = 파일 받기가 막는 값. 목록 · 상세 같은 값. 옛 등록 · 낱말 밖이면 null(기록 없음) */
  visibility?: Visibility | null
}
export type CatalogIoField = { name: string; description: string | null; size: string | null }
export type CatalogPairLine = {
  aas_composition_id: number
  ai_model_id: number
  model_name: string
  ai_dataset_id: number
  dataset_name: string
  /** 등록 2단계 제목(0296 · 이 짝 모델 판의 제목). 없으면 칸 없음 */
  dataset_title?: string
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
    train_lineage?: TrainLineageRow[]
    ancestry?: AncestryRow[]
  }

export type CatalogDataset = {
  ai_dataset_id: number
  name: string
  /** 등록 2단계 제목(0296 · 지우지 않은 모델 중 가장 새 등록의 제목). 없으면 칸 없음 */
  title?: string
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
  annotation_file?: string | null
  /** 줄의 출처(0297): 올린 데이터 · 학습 결과로 생긴 데이터(학습 번호 오름차순 · 원본 데이터셋 번호). 옛 서비스는 칸 없음 */
  origin?: CatalogDatasetOrigin
  /** 공개 범위(0304): 데이터셋 파일 받기가 막는 값(대표 판에 묶인 가장 이른 등록의 카드 값, 없으면 그 등록의 모델 값). 목록 · 상세 같은 값. 없으면 null(기록 없음) */
  visibility?: Visibility | null
}
export type CatalogDatasetOriginRun = {
  train_run_id: number
  ai_model_id: number | null
  /** 지운 모델이면 null */
  model_name: string | null
  ai_model_version_id: number | null
}
export type CatalogDatasetOrigin =
  | { kind: "uploaded" }
  | { kind: "trained"; runs: CatalogDatasetOriginRun[]; source_dataset_id: number | null }
export type CatalogDatasetVersion = {
  aid_version_id: number
  version: string
  created_at: string | null
  records: number | null
  columns: number | null
}
// visibility_differs(0304): 이 데이터셋에 묶인 등록들의 받기 값(기록 없음도 한 값)이 둘 이상인가. 옛 응답이면 false
export type CatalogDatasetDetail = CatalogDataset & CatalogEnvironment & { versions: CatalogDatasetVersion[]; pairs: CatalogPairLine[]; visibility_differs: boolean }

export type CatalogPairDetail = CatalogPairLine &
  CatalogEnvironment & {
    model: Omit<CatalogModelDetail, "environment" | "environment_omitted"> | null
    dataset: Omit<CatalogDatasetDetail, "environment" | "environment_omitted"> | null
  }
