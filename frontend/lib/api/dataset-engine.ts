// 출처: develop(동료 b9a366b) frontend/lib/api/dataset-engine.ts 전부 + 끝에 우리 0329 의 부르는 법(createDatasetEngine) — 12-18 합침에서 둘을 합침
/**
 * DatasetEngine 클라이언트 (services/dataset-engine). 브라우저에서 불린다.
 *
 * 브라우저는 같은 출처의 /api/dataset-engine 중계만 부르고, 중계가 서버에서 DATASET_ENGINE_URL 의 /api/v1 로 넘긴다
 * (app/api/dataset-engine/[...path]/route.ts). 연결 여부는 서버가 정해 화면에 넘긴다(lib/config.ts 의 isDatasetEngineLive).
 *
 * 응답 타입은 화면에서 쓰는 필드만 선언했다. 전체 스키마는 백엔드 /docs 참고.
 */

/** 같은 출처 중계. 뒤에 붙는 경로는 DatasetEngine 의 /api/v1 아래 경로다. */
const BASE = "/api/dataset-engine"

type FieldError = { loc?: unknown[]; msg?: string }

/**
 * 실패 응답의 사람이 읽을 글. 오는 모양이 넷이다.
 *  ① 중계 자체 오류  {"error": {"code", "message", "retryable"}}  (닿지 못함 · 설정 없음 · 없는 경로)
 *  ② 서비스 404     {"detail": "not found: …"}
 *  ③ 서비스 409/422 {"detail": {"message", "blocking_issues"?}}
 *  ④ 요청 형식 오류  {"detail": [{"loc", "msg"}, …]}  (FastAPI 기본 422)
 * 어느 것도 아니면(본문 없음 · JSON 아님) 일반 문장이다. ④ 의 칸 이름 · 영어 글은 detail 에 남고 화면 글에는 싣지 않는다.
 */
export function datasetEngineMessage(status: number, body: unknown): string {
  const b = body as { error?: { message?: unknown }; detail?: unknown } | null
  const relay = b?.error?.message
  if (typeof relay === "string" && relay) return relay
  const detail = b?.detail
  if (typeof detail === "string" && detail) return detail
  if (Array.isArray(detail)) {
    if ((detail as FieldError[]).some((d) => d.msg)) return "요청 형식이 맞지 않아요. 입력한 내용을 확인해 주세요."
  }
  const message = (detail as { message?: unknown } | null)?.message
  if (typeof message === "string" && message) return message
  return status >= 500 || status === 0 || status === 429 ? "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요." : "이 요청은 처리할 수 없어요."
}

export class DatasetEngineError extends Error {
  status: number
  /** 서비스가 준 detail(없으면 응답 본문 전체). blocking_issues · validation 을 읽는 곳이 쓴다. */
  detail: unknown
  /** 중계 오류 코드(예: dataset_engine.unreachable). 서비스 오류에는 없다. */
  code: string | null
  /** 응답 머리글 X-Request-ID. 로그 추적(scripts/local-stack.sh logs --trace)에 쓴다. */
  requestId: string | null
  constructor(status: number, body: unknown, requestId: string | null = null) {
    super(datasetEngineMessage(status, body))
    const b = body as { error?: { code?: unknown }; detail?: unknown } | null
    this.status = status
    this.detail = b?.detail ?? body
    this.code = typeof b?.error?.code === "string" ? b.error.code : null
    this.requestId = requestId
  }
  /** 409 응답의 blocking_issues (생성 보류 사유) */
  get blockingIssues(): string[] {
    return ((this.detail as { blocking_issues?: string[] } | null)?.blocking_issues ?? []) as string[]
  }
}

/** 본문 글 → JSON. JSON 이 아니면 null(글을 그대로 오류 문구로 쓰지 않는다 — HTML 오류 쪽일 수 있다). */
function jsonOrNull(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

async function call<T>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : ""
  const res = await fetch(`${BASE}${path}${qs}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // 앞단 프록시의 HTML 오류 쪽 같은 JSON 아닌 본문. 실패면 상태 번호로 알리고, 성공인데 이러면 응답이 깨진 것이다.
    if (res.ok) throw new DatasetEngineError(502, null, res.headers.get("x-request-id"))
  }
  if (!res.ok) throw new DatasetEngineError(res.status, data, res.headers.get("x-request-id"))
  return data as T
}

export function downloadUrl(datasetId: string): string {
  return `${BASE}/mapping/datasets/${datasetId}/download`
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
  const form = new FormData()
  for (const f of files) form.append("files", f, (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
  if (annotation) form.append("annotation", annotation, annotation.name)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", `${BASE}/ingestion/uploads`)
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
      else reject(new DatasetEngineError(xhr.status, data, xhr.getResponseHeader("x-request-id")))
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
  /** 명판에 입력이 제대로 적혀 있지 않을 때 "inputs_not_defined" */
  input_notice?: string | null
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
  lineage?: { specialized?: PreprocessingRecord }
}

/** 공통 · 특화 전처리(전처리 에이전트) 기록 — DatasetEngine lineage.specialized · AI Works 테이블 dataset_build.preprocessing_result */
export interface PreprocessingRecord {
  status: "done" | "skipped"
  note?: string
  agent_run_id?: string
  task?: string
  common?: {
    quality_flag: boolean | null
    quality_criteria: Record<string, boolean> | null
    quality_findings: { criterion: string; kind: string; columns: string[]; evidence: string }[] | null
    cleaning_changes: number | null
  }
  specialized?: {
    plan: string[] | null
    output_shape: number[] | null
    input_rows: number | null
    dropped_row_positions: number[] | null
    attempts: number | null
    validation_passed: boolean | null
    failed_stage: string | null
    error: string | null
  }
}

/** GET mapping/builds/{id} 에서 화면이 쓰는 칸 */
export interface DatasetBuildState {
  build_id: string
  current_step: "candidates_ready" | "mapping_confirmed" | "standard_ready" | "validation_failed" | "completed"
  ai_ready_dataset_id: string | null
  last_validation: { issues?: { severity: string; message: string }[] } | null
}

export const mapping = {
  build: (buildId: string) => call<DatasetBuildState>("GET", `/mapping/builds/${buildId}`),
  dataset: (datasetId: string) => call<AIReadyDataset>("GET", `/mapping/datasets/${datasetId}`),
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
  // task: 모델의 과제 종류 — 표준 데이터 다음의 공통 · 특화 전처리(전처리 에이전트)가 쓴다
  generate: (buildId: string, opts: { outputFormat?: string; name?: string; catalogKey?: string; task?: string } = {}) =>
    call<AIReadyDataset>("POST", `/mapping/builds/${buildId}/generate`, {
      output_format: opts.outputFormat ?? "csv",
      name: opts.name,
      catalog_key: opts.catalogKey,
      task: opts.task,
    }),
}

/* ------------------------------------------------------------------ AAS 카탈로그 */

export const catalog = {
  datasetAas: (datasetId: string) => call<Record<string, unknown>>("GET", `/catalog/datasets/${datasetId}/aas`),
}

export function catalogAasUrl(datasetId: string): string {
  return `${BASE}/catalog/datasets/${datasetId}/aas`
}

/** 생성된 AI-Ready CSV 를 받아 상위 n 행을 [헤더, ...행] 으로 돌려준다 (미리보기용). */
export async function fetchDatasetPreview(datasetId: string, n = 5): Promise<string[][]> {
  const res = await fetch(downloadUrl(datasetId))
  if (!res.ok) throw new DatasetEngineError(res.status, jsonOrNull(await res.text()), res.headers.get("x-request-id"))
  const lines = (await res.text()).split(/\r?\n/).filter(Boolean).slice(0, n + 1)
  return lines.map((l) => l.split(","))
}

/** 기존 스텁 호환 */
export async function listDatasets() {
  return []
}

/* ------------------------------------------------------------------ 부르는 법 */

export type EngineClientOptions = {
  /** 앞에 붙는 주소. 기본은 같은 출처 중계. 시험 · 스크립트는 DatasetEngine 의 /api/v1 을 바로 적는다. */
  base?: string
  /** 기본은 전역 fetch. */
  fetchImpl?: typeof fetch
}

const unreachable = () => ({ error: { code: "dataset_engine.unreachable", message: "데이터 엔진에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.", retryable: true } })

export function createDatasetEngine({ base = BASE, fetchImpl }: EngineClientOptions = {}) {
  const doFetch = (url: string, init: RequestInit): Promise<Response> => (fetchImpl ?? globalThis.fetch)(url, init)

  async function send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await doFetch(url, init)
    } catch {
      throw new DatasetEngineError(0, unreachable())
    }
  }

  async function call<T>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
    const qs = query ? `?${new URLSearchParams(query).toString()}` : ""
    const res = await send(`${base}${path}${qs}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    })
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      // 앞단 프록시의 HTML 오류 쪽 같은 JSON 아닌 본문. 실패면 상태 번호로 알리고, 성공인데 이러면 응답이 깨진 것이다.
      if (res.ok) throw new DatasetEngineError(502, null, res.headers.get("x-request-id"))
    }
    if (!res.ok) throw new DatasetEngineError(res.status, data, res.headers.get("x-request-id"))
    return data as T
  }

  /** 파일 하나를 올린다. 올린 위치(location · pattern)로 바로 CSV 소스를 만들 수 있다. */
  async function upload(file: Pick<File, "name"> & Blob): Promise<UploadResult> {
    const form = new FormData()
    form.append("files", file, file.name)
    const res = await send(`${base}/ingestion/uploads`, { method: "POST", body: form, cache: "no-store" })
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      if (res.ok) throw new DatasetEngineError(502, null, res.headers.get("x-request-id"))
    }
    if (!res.ok) throw new DatasetEngineError(res.status, data, res.headers.get("x-request-id"))
    return data as UploadResult
  }

  return {
    ingestion: {
      upload,
      createSource: (name: string, config: CsvSourceConfig) => call<DataSource>("POST", "/ingestion/sources", { name, connector_type: "csv", config }),
      test: (sourceId: string) => call<ConnectionTest>("POST", `/ingestion/sources/${sourceId}/test`),
      discover: (sourceId: string) => call<DataSource>("POST", `/ingestion/sources/${sourceId}/discover`),
      register: (sourceId: string, groupId: string, countRows = true) =>
        call<LegacyDataset>("POST", `/ingestion/sources/${sourceId}/groups/${groupId}/register`, { count_rows: countRows }),
    },
    mapping: {
      parseRequirements: (aasEnv: unknown, includeTargets = true) =>
        call<RequirementSet>("POST", "/mapping/requirements/parse", aasEnv, { include_targets: String(includeTargets) }),
      createBuild: (requirementSetId: string, legacyDatasetId: string) =>
        call<{ build_id: string }>("POST", "/mapping/builds", { requirement_set_id: requirementSetId, legacy_dataset_id: legacyDatasetId }),
      review: (buildId: string) => call<Review>("GET", `/mapping/builds/${buildId}/review`),
      decide: (buildId: string, decisions: UserDecision[], decidedBy?: string) =>
        call<Review>("POST", `/mapping/builds/${buildId}/decisions`, { decisions, decided_by: decidedBy }),
      confirm: (buildId: string, decidedBy?: string) =>
        call<{ spec_id: string; spec_hash: string }>("POST", `/mapping/builds/${buildId}/confirm`, { decided_by: decidedBy }),
      /** catalogKey: 카탈로그 폴더(ai-ready/{catalogKey}/{dataset_id}/) — 플랫폼 모델 ID. task: 모델의 과제 종류(전처리 에이전트가 쓴다). */
      generate: (buildId: string, opts: { outputFormat?: string; name?: string; catalogKey?: string; task?: string } = {}) =>
        call<AIReadyDataset>("POST", `/mapping/builds/${buildId}/generate`, {
          output_format: opts.outputFormat ?? "csv",
          name: opts.name,
          catalog_key: opts.catalogKey,
          task: opts.task,
        }),
      dataset: (datasetId: string) => call<AIReadyDataset>("GET", `/mapping/datasets/${datasetId}`),
    },
  }
}

export type DatasetEngine = ReturnType<typeof createDatasetEngine>
