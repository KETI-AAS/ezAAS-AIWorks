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

export const ingestion = {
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

export interface RequirementSet {
  requirement_set_id: string
  model_name: string | null
  inputs: { input_id: string; name: string }[]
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

export interface AIReadyDataset {
  ai_ready_dataset_id: string
  name: string
  format: string
  record_count: number
  column_count: number
  columns: string[]
  validation: { passed: boolean; checks: Record<string, boolean>; issues: { code: string; severity: string; message: string }[] }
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
  generate: (buildId: string, outputFormat = "csv") =>
    call<AIReadyDataset>("POST", `/mapping/builds/${buildId}/generate`, { output_format: outputFormat }),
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
