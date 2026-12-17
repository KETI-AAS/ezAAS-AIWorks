// 출처: develop 535096b frontend/lib/api/dataset-engine.ts · 바꿈: 학습 2 · 3단계가 쓰는 부분만 남김(저장소 연결 · 명세 재사용 · 카탈로그 · 미리보기 뺌) · 업로드는 XMLHttpRequest 대신 fetch · 부르는 법(주소 · fetch)을 끼워 넣을 수 있게 함(시험 · 스크립트용) · 닿지 못하면 코드가 있는 오류로 바꿈
/**
 * DatasetEngine 클라이언트 (services/dataset-engine). 브라우저에서 불린다.
 *
 * 브라우저는 같은 출처의 /api/dataset-engine 중계만 부르고, 중계가 서버에서 DATASET_ENGINE_URL 의 /api/v1 로 넘긴다
 * (app/api/dataset-engine/[...path]/route.ts). 응답 타입은 화면에서 쓰는 필드만 선언했다. 전체 스키마는 백엔드 /docs 참고.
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
 * 어느 것도 아니면(본문 없음 · JSON 아님) 상태 번호만 적는다.
 */
export function datasetEngineMessage(status: number, body: unknown): string {
  const b = body as { error?: { message?: unknown }; detail?: unknown } | null
  const relay = b?.error?.message
  if (typeof relay === "string" && relay) return relay
  const detail = b?.detail
  if (typeof detail === "string" && detail) return detail
  if (Array.isArray(detail)) {
    const lines = (detail as FieldError[])
      .map((d) => {
        const where = Array.isArray(d.loc) ? d.loc.filter((p) => p !== "body").join(".") : ""
        return d.msg ? (where ? `${where}: ${d.msg}` : d.msg) : ""
      })
      .filter(Boolean)
    if (lines.length) return `요청 형식이 맞지 않습니다 — ${lines.join(" · ")}`
  }
  const message = (detail as { message?: unknown } | null)?.message
  if (typeof message === "string" && message) return message
  return `요청 실패 (HTTP ${status})`
}

export class DatasetEngineError extends Error {
  status: number
  /** 서비스가 준 detail(없으면 응답 본문 전체). blocking_issues · validation 을 읽는 곳이 쓴다. */
  detail: unknown
  /** 중계 오류 코드(예: dataset_engine.unreachable). 서비스 오류에는 없다. */
  code: string | null
  /** 응답 머리글 X-Request-ID. 로그 추적에 쓴다. */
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

/* ------------------------------------------------------------------ 타입 */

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

export interface SchemaGroup {
  group_id: string
  columns: { name: string; type: string }[]
  file_count: number
  total_bytes: number
  notes?: string[]
}

export interface DataSource {
  source_id: string
  name: string
  status: string
  groups: SchemaGroup[]
}

export interface LegacyDataset {
  legacy_dataset_id: string
  name: string
  record_count: number
  column_count: number
  time_column: string | null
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

export interface ModelInputRequirement {
  input_id: string
  order_index: number
  name: string
  display_name: string | null
  definition: string | null
  semantic_id: string | null
  is_required_input: boolean
  role: "input" | "target" | string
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
  spec_id?: string
  version?: string
}

/* ------------------------------------------------------------------ 부르는 법 */

export type EngineClientOptions = {
  /** 앞에 붙는 주소. 기본은 같은 출처 중계. 시험 · 스크립트는 DatasetEngine 의 /api/v1 을 바로 적는다. */
  base?: string
  /** 기본은 전역 fetch. */
  fetchImpl?: typeof fetch
}

const unreachable = () => ({ error: { code: "dataset_engine.unreachable", message: "DatasetEngine 에 연결하지 못했습니다", retryable: true } })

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
