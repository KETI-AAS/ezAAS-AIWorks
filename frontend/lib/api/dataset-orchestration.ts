/**
 * Dataset Orchestration 백엔드 클라이언트 (services/dataset-orchestration).
 *
 * NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL 이 설정되어 있을 때만 사용한다.
 * 비어 있으면 화면은 기존 데모 데이터로 동작한다 (isOrchestrationLive()).
 *
 * 응답 타입은 화면에서 쓰는 필드만 선언했다. 전체 스키마는 백엔드 /docs 참고.
 */

const BASE = (process.env.NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL ?? "").replace(/\/+$/, "")

export function isOrchestrationLive(): boolean {
  return BASE.length > 0
}

export class OrchestrationError extends Error {
  status: number
  detail: unknown
  constructor(status: number, detail: unknown) {
    const msg =
      typeof detail === "string"
        ? detail
        : (detail as { message?: string } | null)?.message ?? `요청 실패 (HTTP ${status})`
    super(msg)
    this.status = status
    this.detail = detail
  }
  /** 409 응답의 blocking_issues (생성 보류 사유) */
  get blockingIssues(): string[] {
    return ((this.detail as { blocking_issues?: string[] } | null)?.blocking_issues ?? []) as string[]
  }
}

async function call<T>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  if (!BASE) throw new Error("NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL 이 설정되지 않았어요")
  const qs = query ? `?${new URLSearchParams(query).toString()}` : ""
  const res = await fetch(`${BASE}/api/v1${path}${qs}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new OrchestrationError(res.status, data?.detail ?? data)
  return data as T
}

export function downloadUrl(datasetId: string): string {
  return `${BASE}/api/v1/mapping/datasets/${datasetId}/download`
}

/* ------------------------------------------------------------------ 수집(커넥터) */

export interface CsvSourceConfig {
  location: string
  pattern?: string
  annotation_uri?: string | null
  encoding?: string
}

export interface ConnectionTest {
  ok: boolean
  file_count: number
  total_bytes: number
  message: string
  warnings: string[]
}

export interface DataSourceRef {
  file_count: number
  profile_basis: string
  row_count_exact: boolean
}

export interface SchemaGroup {
  group_id: string
  columns: { name: string; type: string }[]
  file_count: number
  total_bytes: number
  type_conflicts: Record<string, string[]>
  /** exact = 모든 파일 헤더 확인 / sampled = 표본 파일 헤더로 추정 (파일이 매우 많을 때) */
  schema_basis?: "exact" | "sampled"
  checked_file_count?: number | null
  notes?: string[]
}

export interface DataSource {
  source_id: string
  name: string
  status: string
  groups: SchemaGroup[]
}

export interface AnnotationInfo {
  columns: Record<string, unknown>
  missing_in_data: string[]
  has_unit: boolean
  warnings: string[]
}

export interface LegacyDataset {
  legacy_dataset_id: string
  name: string
  record_count: number
  column_count: number
  time_column: string | null
  source_ref: DataSourceRef | null
}

/** 업로드 결과 — location/pattern 으로 바로 CSV 소스를 만들 수 있다 */
export interface UploadResult {
  upload_id: string
  location: string
  pattern: string
  annotation_uri: string | null
  storage: "s3" | "local"
  tables: { path: string; source: string; encoding: string | null; rows: number | null; bytes: number }[]
  skipped: string[]
  warnings: string[]
  total_bytes: number
}

/** 파일 업로드 (진행률 콜백을 위해 XMLHttpRequest 사용) */
function uploadFiles(files: File[], annotation: File | null, onProgress?: (ratio: number) => void): Promise<UploadResult> {
  if (!BASE) return Promise.reject(new Error("NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL 이 설정되지 않았어요"))
  const form = new FormData()
  for (const f of files) form.append("files", f, (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
  if (annotation) form.append("annotation", annotation, annotation.name)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", `${BASE}/api/v1/ingestion/uploads`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total)
    }
    xhr.onload = () => {
      let data: unknown = null
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {
        data = xhr.responseText
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as UploadResult)
      else reject(new OrchestrationError(xhr.status, (data as { detail?: unknown } | null)?.detail ?? data))
    }
    xhr.onerror = () => reject(new Error("업로드 중 연결이 끊겼습니다. 백엔드가 실행 중인지 확인하세요"))
    xhr.send(form)
  })
}

export const ingestion = {
  upload: uploadFiles,
  createSource: (name: string, config: CsvSourceConfig) =>
    call<DataSource>("POST", "/ingestion/sources", { name, connector_type: "csv", config }),
  test: (sourceId: string) => call<ConnectionTest>("POST", `/ingestion/sources/${sourceId}/test`),
  discover: (sourceId: string) => call<DataSource>("POST", `/ingestion/sources/${sourceId}/discover`),
  annotation: (sourceId: string, groupId: string) =>
    call<AnnotationInfo | null>("GET", `/ingestion/sources/${sourceId}/groups/${groupId}/annotation`),
  preview: (sourceId: string, groupId: string) =>
    call<Record<string, unknown>[]>("GET", `/ingestion/sources/${sourceId}/groups/${groupId}/preview`),
  register: (sourceId: string, groupId: string, countRows = true) =>
    call<LegacyDataset>("POST", `/ingestion/sources/${sourceId}/groups/${groupId}/register`, { count_rows: countRows }),
}

/* ------------------------------------------------------------------ 매핑 */

export interface RequirementAttribute {
  value: unknown
  label: unknown
  status: string
  required?: boolean
}

export interface ModelInputRequirement {
  input_id: string
  order_index: number
  name: string
  display_name: string | null
  definition: string | null
  semantic_id: string | null
  is_required_input: boolean
  role: "input" | "target" | string
  attributes: Record<string, RequirementAttribute | undefined>
}

export interface RequirementSet {
  requirement_set_id: string
  model_name: string | null
  model_version: string | null
  inputs: ModelInputRequirement[]
  warnings: string[]
}

export type Tier = "recommended" | "needs_review" | "suspected_mismatch" | "excluded"

export interface CandidateEvaluation {
  column_name: string
  similarity: number
  score: number
  tier: Tier
  category: string
  summary: string
  mismatches: string[]
  unknowns: string[]
  needs_confirmation: string[]
  dtype_cast: string | null
  unit_conversion: { source_unit: string; target_unit: string; scale: number; offset: number } | null
}

export interface ReviewItem {
  input_id: string
  input_name: string
  order_index: number
  is_required_input: boolean
  requirement: Record<string, { value: unknown; label: unknown; status: string; required: boolean } | undefined>
  requirement_unknowns: string[]
  candidates: { primary: string | null; resolution: string; message: string; candidates: CandidateEvaluation[] }
  state: { status: "pending" | "confirmed" | "unmapped"; column_name: string | null }
}

export interface Review {
  build_id: string
  items: ReviewItem[]
  ready_to_confirm: boolean
  blocking_issues: string[]
}

export interface Feasibility {
  inference: string
  inference_label: string
  training: string | null
  training_label: string | null
  summary: string
  inputs: { input_id: string; name: string; role: string; feasibility: string; column: string | null; notes: string[] }[]
}

export interface UserDecision {
  input_id: string
  decision: "accept_recommendation" | "select_candidate" | "select_column" | "leave_unmapped" | "supplement"
  column_name?: string
  acknowledge_mismatch?: boolean
  assume_target_unit?: boolean
  comment?: string
}

/** 같은 모델로 확정했던 매핑 명세 추천 */
export interface SpecSuggestion {
  spec_id: string
  version: number
  created_at: string
  decided_by: string | null
  model_name: string | null
  source_name: string
  source_uri: string | null
  same_requirements: boolean
  same_schema: boolean
  mapped_count: number
  present_count: number
  missing_columns: string[]
  coverage: number
  generated_datasets: number
  entries: { input_name: string; source_column: string | null }[]
}

export interface ReuseImpact {
  input_id: string
  input_name: string
  reused: boolean
  reasons: string[]
  source_column: string | null
}

export interface ReuseResult {
  build_id: string
  reused_from_spec_id: string
  impact: ReuseImpact[]
  needs_review: ReuseImpact[]
}

/** AAS 카탈로그 적재 정보 (ai-ready/{model}/{dataset_id}/) */
export interface CatalogInfo {
  aas_id: string
  aas_uri: string
  data_uri: string
  spec_uri: string
  prefix: string
  model_slug: string
  layers: { source_layer: string | null; raw: string | null; standardized: string | null }
}

export interface AIReadyDataset {
  ai_ready_dataset_id: string
  name: string
  format: string
  record_count: number
  column_count: number
  columns: string[]
  validation: { passed: boolean; checks: Record<string, boolean>; issues: { code: string; severity: string; message: string }[] }
  spec_id?: string
  version?: string
  catalog?: Partial<CatalogInfo>
}

export const mapping = {
  parseRequirements: (aasEnv: unknown, includeTargets = true) =>
    call<RequirementSet>("POST", "/mapping/requirements/parse", aasEnv, { include_targets: String(includeTargets) }),
  createBuild: (requirementSetId: string, legacyDatasetId: string) =>
    call<{ build_id: string }>("POST", "/mapping/builds", {
      requirement_set_id: requirementSetId,
      legacy_dataset_id: legacyDatasetId,
    }),
  review: (buildId: string) => call<Review>("GET", `/mapping/builds/${buildId}/review`),
  feasibility: (buildId: string) => call<Feasibility>("GET", `/mapping/builds/${buildId}/feasibility`),
  decide: (buildId: string, decisions: UserDecision[], decidedBy?: string) =>
    call<Review>("POST", `/mapping/builds/${buildId}/decisions`, { decisions, decided_by: decidedBy }),
  confirm: (buildId: string, decidedBy?: string) =>
    call<{ spec_id: string; spec_hash: string }>("POST", `/mapping/builds/${buildId}/confirm`, { decided_by: decidedBy }),
  suggestSpecs: (requirementSetId: string, legacyDatasetId: string) =>
    call<SpecSuggestion[]>("GET", "/mapping/specs/suggest", undefined, {
      requirement_set_id: requirementSetId,
      legacy_dataset_id: legacyDatasetId,
    }),
  reuseSpec: (specId: string, legacyDatasetId: string, requirementSetId: string) =>
    call<ReuseResult>("POST", `/mapping/specs/${specId}/reuse`, {
      legacy_dataset_id: legacyDatasetId,
      requirement_set_id: requirementSetId,
    }),
  /** catalogKey: 카탈로그 폴더(ai-ready/{catalogKey}/{dataset_id}/) — 플랫폼 모델 ID */
  generate: (buildId: string, opts: { outputFormat?: string; name?: string; catalogKey?: string } = {}) =>
    call<AIReadyDataset>("POST", `/mapping/builds/${buildId}/generate`, {
      output_format: opts.outputFormat ?? "csv",
      name: opts.name,
      catalog_key: opts.catalogKey,
    }),
}

/* ------------------------------------------------------------------ AAS 카탈로그 */

export const catalog = {
  datasetAas: (datasetId: string) => call<Record<string, unknown>>("GET", `/catalog/datasets/${datasetId}/aas`),
}

export function catalogAasUrl(datasetId: string): string {
  return `${BASE}/api/v1/catalog/datasets/${datasetId}/aas`
}

/** 생성된 AI-Ready CSV 를 받아 상위 n 행을 [헤더, ...행] 으로 돌려준다 (미리보기용). */
export async function fetchDatasetPreview(datasetId: string, n = 5): Promise<string[][]> {
  const res = await fetch(downloadUrl(datasetId))
  if (!res.ok) throw new OrchestrationError(res.status, await res.text())
  const lines = (await res.text()).split(/\r?\n/).filter(Boolean).slice(0, n + 1)
  return lines.map((l) => l.split(","))
}

/** 기존 스텁 호환 */
export async function listDatasets() {
  return []
}
