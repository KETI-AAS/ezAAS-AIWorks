// 브라우저에서 부른다. 같은 출처의 /api/de/... 중계만 부르고 DE 주소는 모른다.
import type { OutputPage } from "@/lib/training/output-lines"
import type { TrainRunReport } from "@/lib/training/report-body"
import { messageForError } from "./messages"

export type { TrainRunReport } from "@/lib/training/report-body"

const BASE = "/api/de"
const DEFAULT_RETRY_SECONDS = 5

export type DeOk<T> = { kind: "ok"; status: number; data: T }
export type DeWait = { kind: "wait"; retryAfterSeconds: number; code: string; message: string }
export type DeFail = {
  kind: "error"
  status: number
  code: string
  message: string
  retryable: boolean
  // DE 가 본문에 적어 준 문구 그대로. 없으면 null.
  deMessage: string | null
}
export type DeResult<T> = DeOk<T> | DeWait | DeFail

// 모델 올리기 판정(계약 3장). missing: 빠진 것, conflicts: 칸 이름 → 엇갈림 내용.
export type ReadinessMissing = { what: string; fill: string }
// 엇갈림마다 꼴이 다르다(aas · file · chosen 만이 아니다). 읽는 곳은 lib/de/conflict-text.ts 한 곳.
export type ReadinessConflict = Readonly<Record<string, unknown>>
export type Readiness = {
  state: string
  missing: ReadinessMissing[] | null
  conflicts: Record<string, ReadinessConflict> | null
  /** answers_not_compared 면 기준 답이 없어 값은 맞대지 않았다. 맞댄 판 · 옛 엔진에는 없다. */
  answer_check?: string | null
}
export type PrepareInfo = {
  job_id: number
  status: string
  error: unknown
  provenance?: string | null
  job_provenance?: string | null
  scan_verdict?: string | null
}
// 올리기 잡 상태(GET /prep-jobs/{id}). 상태: queued · running · succeeded · failed.
export type PrepJobBody = {
  job_id: number
  kind?: string
  status: string
  error?: { code?: string; message?: string } | null
  provenance?: string | null
}

// 확인 필요 판의 관리자 결정(계약 3장 「확인 필요 판의 승인 · 거절」). 마지막 올리기 잡이 확인 필요이고 관리자가 정했을 때만 값이 있다.
// 잡 상태와 다른 축이다 — 잡은 결정 뒤에도 failed · prep.needs_review 로 남으므로 화면은 이것을 먼저 본다.
export type ReviewInfo = {
  decision: "approved" | "rejected"
  by: number | null
  at: string | null
  reason: string | null
}

export type ModelVersionStatus = {
  ai_model_version_id: number
  prepare: PrepareInfo | null
  // 확인 필요 판의 결정. 없으면(결정 전 · 확인 필요가 아님) null. 옛 DE 는 칸 자체가 없다.
  review?: ReviewInfo | null
  // 명세 행이 없으면 null. 옛 DE 는 칸 자체가 없다.
  readiness?: Readiness | null
  // error_code: failed 의 까닭. 스택이 옛 판이면 안 온다.
  serving: { state: string; desired_state: string; error_code?: string | null; changed_at: string | null }
}
// 엔진 서빙 명세의 입력 칸 하나. 이름은 올린 판의 이름 그대로다(공백 · 단위 포함).
export type InputContractFeature = {
  name: string
  dtype: string
  unit?: string | null
  train_min?: number | null
  train_max?: number | null
  allowed_values?: string[] | null
  is_required?: boolean
}
export type OutputContractItem = {
  name: string
  meaning?: string | null
  dimension?: string | null
  size?: number | null
  size_raw?: unknown
  labels?: string[] | null
  dtype?: string | null
  source?: string | null
  // 값 글 → 언어 → 이름. 타깃 줄에만 있고, 옛 판의 저장된 계약에는 열쇠 자체가 없다.
  label_names?: Record<string, Record<string, string>> | null
  // 확률 칸이 어느 값의 확률인지(값 글). 옛 판에는 열쇠가 없다.
  probability_of?: string | null
  // 정답 열(학습 때 맞히려던 칸)인 출력. 옛 판에는 열쇠가 없다.
  is_target?: boolean | null
}
// prepared=false 면 limits 말고 비어 있다.
export type InputContractView = {
  ai_model_version_id: number
  prepared: boolean
  modality: string | null
  problem_type: string | null
  min_input_rows?: number | null
  max_input_rows?: number | null
  features?: InputContractFeature[] | null
  input_contract?: Record<string, unknown> | null
  output_contract?: { element?: string | null; outputs?: OutputContractItem[] | null } | null
  provenance: string | null
  limits?: Record<string, unknown> | null
}
export type ServingStatus = Record<string, unknown>
// provenance: real · simulated · unknown (계약 13장). 없으면 모르는 것으로 본다.
export type PredictResponse = { result_id: number; predictions: unknown[]; provenance?: string | null }
// 202. done_result_id · done_predictions 는 DE 가 도중에 넘겼을 때만 채운다.
export type PredictAccepted = {
  job_id: number
  kind: string
  status: string
  done_result_id?: number | null
  done_predictions?: unknown[] | null
  done_provenance?: string | null
}
export type JobBody = {
  job_id: number
  kind?: string
  status: string
  processed?: number | null
  total?: number | null
  // 기다리는 잡에만 오는 대략의 순번. 없을 수 있다.
  queue_position?: number | null
  // 다시 시도 칸. 옛 엔진은 없다. silent_seconds 는 엔진 시계로 잰 값이라 브라우저가 다시 재지 않는다.
  attempt?: number | null
  max_attempts?: number | null
  restarted?: boolean
  heartbeat_at?: string | null
  silent_seconds?: number | null
  error?: { code?: string; message?: string } | null
  // 성공한 잡만 값이 있다.
  provenance?: string | null
}
export type InferenceResultBody = {
  result_id: number
  ai_model_version_id?: number
  inference_job_id: number | null
  continued_by_job?: number | null
  input_row_count: number
  prediction_count: number
  predictions: unknown[] | null
  storage_object_id: number | null
  execution_ms: number | null
  created_at: string
  provenance?: string | null
  // 본문 없이 파일로만 남은 결과의 파일 정보. 본문 결과면 null, 옛 엔진은 칸이 없다.
  result_file?: InferenceResultFile | null
}
// 결과 파일 한 개의 정보(읽기 몸통의 result_file). content_hash 는 저장 행 해시.
export type InferenceResultFile = {
  download_path: string
  size_bytes: number
  content_hash: string | null
  purged: boolean
}
export type ResultListItem = {
  result_id: number
  inference_job_id: number | null
  continued_by_job: number | null
  input_row_count: number
  prediction_count: number
  execution_ms: number | null
  created_at: string
  provenance?: string | null
}
export type ResultList = { items: ResultListItem[]; next_before: number | null }
// 파일 한도는 DE 가 주기 시작하면 채워진다. 없을 수 있다.
export type InputContractLimits = {
  limits?: {
    online_max_table_bytes?: number
    job_max_input_bytes?: number
    online_max_file_bytes?: number
    job_max_file_bytes?: number
  }
}

function retrySeconds(header: string | null): number {
  const n = header === null ? NaN : Number(header)
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_RETRY_SECONDS
}

// 엔진에 닿지 못했을 때의 옮김. call 과 파일 열기가 같이 쓴다.
function unreachable(): DeWait {
  return {
    kind: "wait",
    retryAfterSeconds: DEFAULT_RETRY_SECONDS,
    code: "relay.de_unreachable",
    message: messageForError("relay.de_unreachable", 503),
  }
}

// 성공이 아닌 응답(상태 · 읽은 본문)을 DeWait(503) 또는 DeFail 로 옮긴다.
function failureOf(res: Response, body: unknown): DeWait | DeFail {
  const err = (body as { error?: { code?: string; message?: string; retryable?: boolean } } | null)?.error
  const code = err?.code ?? `http.${res.status}`
  if (res.status === 503) {
    return {
      kind: "wait",
      retryAfterSeconds: retrySeconds(res.headers.get("Retry-After")),
      code,
      message: messageForError(code, 503),
    }
  }
  return {
    kind: "error",
    status: res.status,
    code,
    message: messageForError(code, res.status),
    retryable: err?.retryable ?? false,
    deMessage: typeof err?.message === "string" && err.message ? err.message : null,
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<DeResult<T>> {
  let res: Response
  try {
    res = await fetch(path.startsWith("/") ? path : `${BASE}/${path}`, { ...init, cache: "no-store" })
  } catch {
    return unreachable()
  }

  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }

  if (res.ok) return { kind: "ok", status: res.status, data: body as T }
  return failureOf(res, body)
}

export const getModelVersion = (id: number) => call<ModelVersionStatus>(`model-versions/${id}`)

// 확인 필요 판 승인 · 거절(계약 3장). 둘 다 200 에 {ai_model_version_id, review}. 거절은 까닭 글이 필수다(없으면 DE 가 400).
export type ReviewDecisionBody = { ai_model_version_id: number; review: ReviewInfo }

export const approveReview = (id: number) => call<ReviewDecisionBody>(`model-versions/${id}/review/approve`, { method: "POST" })

export const rejectReview = (id: number, reason: string) =>
  call<ReviewDecisionBody>(`model-versions/${id}/review/reject`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  })

export const wakeModel = (id: number) =>
  call<ServingStatus>(`model-versions/${id}/wake`, { method: "POST" })

export const sleepModel = (id: number) =>
  call<ServingStatus>(`model-versions/${id}/sleep`, { method: "POST" })

// 새 경로를 DE 가 아직 주지 않을 때(404)를 가르는 말. 화면은 한 줄로 알리고 계속 쓴다.
// DE 가 실제로 "없다"고 답한 코드는 길이 없는 것이 아니다. 길이 없으면 코드 없는 404(http.404)로 온다.
const REAL_NOT_FOUND = new Set([
  "inference.result_not_found",
  "inference.result_file_missing",
  "inference.result_file_gone",
  "model_version.not_found",
  "job.not_found",
])
export const isNotServed = (r: DeResult<unknown>) => r.kind === "error" && r.status === 404 && !REAL_NOT_FOUND.has(r.code)

// Idempotency-Key 는 한 번 누를 때마다 하나. 옛 DE 는 무시한다.
export const predict = (id: number, compositionId: number, rows: Record<string, unknown>[], idempotencyKey?: string) =>
  call<PredictResponse | PredictAccepted>(`model-versions/${id}/predict`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify({ aas_composition_id: compositionId, rows }),
  })

// 파일 입력. 파일은 먼저 올려 저장 객체 번호를 받고(file-upload.ts), 여기서는 그 번호만 보낸다.
// 이 경로의 본문 모양은 DE 계획에 따른 것이라 바뀌면 이 함수만 고친다. 답은 predict 와 같다.
export const predictFile = (id: number, compositionId: number, inputStorageObjectId: number, idempotencyKey?: string) =>
  call<PredictResponse | PredictAccepted>(`model-versions/${id}/predict-file`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify({ aas_composition_id: compositionId, input_storage_object_id: inputStorageObjectId }),
  })

// 파일 그대로 넣는 큰 추론. 답은 202 로 잡 번호만 온다.
export const submitInferenceJob = (
  id: number,
  compositionId: number,
  storageObjectId: number,
  rowCount: number,
  idempotencyKey?: string,
) =>
  call<PredictAccepted>("inference-jobs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify({
      ai_model_version_id: id,
      aas_composition_id: compositionId,
      input_storage_object_id: storageObjectId,
      input_row_count: rowCount,
    }),
  })

export const modelEventsUrl = (id: number) => `${BASE}/model-versions/${id}/events`
export const jobEventsUrl = (id: number) => `${BASE}/inference-jobs/${id}/events`
export const prepJobEventsUrl = (id: number) => `${BASE}/prep-jobs/${id}/events`
export const getPrepJob = (id: number) => call<PrepJobBody>(`prep-jobs/${id}`)

export const getInferenceJob = (id: number) => call<JobBody>(`inference-jobs/${id}`)
export const getJobResult = (id: number) => call<{ result_id: number; provenance?: string | null }>(`inference-jobs/${id}/result`)
export const cancelInferenceJob = (id: number) => call<JobBody>(`inference-jobs/${id}/cancel`, { method: "POST" })
export const getInferenceResult = (id: number) => call<InferenceResultBody>(`inference-results/${id}`)
export const inferenceResultFileUrl = (id: number) => `${BASE}/inference-results/${id}/file`

// 결과 파일(JSON 배열)을 흘려 받는다. 몸통을 모으지 않고 스트림 그대로 준다. 실패는 call 과 같은 옮김.
export async function openInferenceResultFile(id: number): Promise<DeResult<ReadableStream<Uint8Array>>> {
  let res: Response
  try {
    res = await fetch(inferenceResultFileUrl(id), { cache: "no-store" })
  } catch {
    return unreachable()
  }
  if (!res.ok) {
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // 본문이 JSON 이 아니면 상태만으로 다룬다.
    }
    return failureOf(res, body)
  }
  // 몸통이 없으면 빈 스트림을 준다. 읽는 쪽이 꼴 오류로 잡는다.
  const stream = res.body ?? new ReadableStream<Uint8Array>({ start: (c) => c.close() })
  return { kind: "ok", status: res.status, data: stream }
}
export const getInputContractLimits = (id: number) => call<InputContractLimits>(`model-versions/${id}/input-contract`)

export function listInferenceResults(id: number, opts: { limit?: number; before?: number | null } = {}) {
  const q = new URLSearchParams()
  if (opts.limit) q.set("limit", String(opts.limit))
  if (opts.before) q.set("before", String(opts.before))
  const qs = q.toString()
  return call<ResultList>(`model-versions/${id}/inference-results${qs ? `?${qs}` : ""}`)
}

// 작업 목록(관리자). 서버의 /api/admin/jobs 를 부른다. DE 가 아직 경로를 주지 않으면 isNotServed 로 가른다.
export type JobListItem = {
  job_id: number
  kind: string
  status: string
  processed: number | null
  total: number | null
  cancel_requested: boolean
  error: { code?: string; message?: string } | null
  created_at: string | null
  started_at: string | null
  finished_at: string | null
  queue_position: number | null
  user_id: number | null
  ai_model_version_id: number | null
  provenance?: string | null
}
export type JobList = { items: JobListItem[]; next_before: string | null }
export type JobListQuery = { kinds?: string[]; statuses?: string[]; limit?: number; before?: string | null }

export function listJobs(opts: JobListQuery = {}) {
  const q = new URLSearchParams()
  for (const k of opts.kinds ?? []) q.append("kind", k)
  for (const s of opts.statuses ?? []) q.append("status", s)
  if (opts.limit) q.set("limit", String(opts.limit))
  if (opts.before) q.set("before", opts.before)
  const qs = q.toString()
  return call<JobList>(`/api/admin/jobs${qs ? `?${qs}` : ""}`)
}

export const cancelTrainRun = (id: number) => call<JobBody>(`train-runs/${id}/cancel`, { method: "POST" })

// 학습 넣기(계약 6장). 본문 칸 이름은 엔진 요청 본문 그대로다.
export type TrainParam = {
  name: string
  type: "int" | "float" | "choice"
  default: number | string
  minimum?: number | null
  maximum?: number | null
  choices?: string[] | null
}
export type TrainAlgorithm = {
  algorithm: string
  framework: string
  problem_types: string[]
  params: TrainParam[]
}
export type TrainMetric = { name: string; higher_is_better: boolean }
// metrics · split_methods 는 옛 엔진이 안 준다.
export type TrainAlgorithmList = {
  algorithms: TrainAlgorithm[]
  metrics?: Record<string, TrainMetric[]>
  split_methods?: string[]
}
export type TrainRunBody = {
  aas_composition_id: number
  // 꼴을 빌릴 모델 판. 화면은 이 칸 없는 학습 본문을 보내지 않는다.
  ai_model_version_id: number
  ai_ready_dataset_id: number
  algorithm: string
  hyperparameters: Record<string, number | string>
  // 적은 값의 출처(엔진 레시피 hyperparameters_source). aas = 모델 AAS 학습 설정 그대로 · user = 사람이 고침. 실을 값이 없으면 안 보낸다.
  hyperparameters_source?: "aas" | "user"
  target_name: string
  problem_type: string
  split: {
    method: string
    time_column?: string
    train_ratio: number
    valid_ratio: number
    test_ratio: number
    random_seed: number | null
  }
  validation: { metric: string; threshold: number } | null
}
// 엔진 계약 `ReadyDatasetItem` 이 비울 수 있다고 한 칸(이름 · 판 · 형식 · 행 수 · 열 수)은 null 로 받는다.
export type ReadyDatasetItem = {
  ai_ready_dataset_id: number
  dataset_build_id: number
  name: string | null
  version: string | null
  format: string | null
  record_count: number | null
  column_count: number | null
  // 데이터셋을 만든 빌드의 모델 판. 옛 엔진은 칸 자체가 없다(undefined) — null 은 엔진이 「없음」이라 답한 것이다.
  build_ai_model_version_id?: number | null
  size_bytes: number
  created_at: string
}
export type ReadyDatasetPage = { items: ReadyDatasetItem[]; next_before: number | string | null }

export const listTrainAlgorithms = () => call<TrainAlgorithmList>("train-algorithms")

export function listReadyDatasets(opts: { limit?: number; before?: number | string | null; aiModelVersionId?: number } = {}) {
  const q = new URLSearchParams()
  if (opts.limit) q.set("limit", String(opts.limit))
  if (opts.aiModelVersionId) q.set("ai_model_version_id", String(opts.aiModelVersionId))
  if (opts.before) q.set("before", String(opts.before))
  const qs = q.toString()
  return call<ReadyDatasetPage>(`ai-ready-datasets${qs ? `?${qs}` : ""}`)
}

// Idempotency-Key 는 넣기를 누를 때마다 하나.
export const submitTrainRun = (body: TrainRunBody, idempotencyKey: string) =>
  call<PredictAccepted>("train-runs", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  })

export const getTrainRun = (id: number) => call<JobBody>(`train-runs/${id}`)
export const trainRunEventsUrl = (id: number) => `${BASE}/train-runs/${id}/events`
// 프로그램 출력 줄(계약 7장). 줄 api 는 after 뒤를 한 쪽(최대 2000줄), 줄 흐름은 같은 events 에 log=true.
export const getTrainRunLogs = (id: number, after: number) => call<OutputPage>(`train-runs/${id}/logs?after=${after}&limit=2000`)
export const trainRunLogEventsUrl = (id: number, after: number) => `${BASE}/train-runs/${id}/events?log=true&log_after=${after}`
// 추론 잡도 같은 꼴(scope request_tagged — 이 요청의 줄만).
export const getInferenceJobLogs = (id: number, after: number) => call<OutputPage>(`inference-jobs/${id}/logs?after=${after}&limit=2000`)
export const inferenceJobLogEventsUrl = (id: number, after: number) => `${BASE}/inference-jobs/${id}/events?log=true&log_after=${after}`
export const getTrainRunReport = (id: number) => call<TrainRunReport>(`train-runs/${id}/report`)
export const trainRunModelFileUrl = (id: number) => `${BASE}/train-runs/${id}/model-file`
export type TrainArtifactKind = "bundle" | "aasx"
export const trainRunArtifactUrl = (id: number, kind: TrainArtifactKind) => `${BASE}/train-runs/${id}/artifacts/${kind}`

// 받기 전에 머리글만 본다. 정리됨 · 저장소 안 닿음이면 오류 몸통이 파일로 받아지지 않게 먼저 알린다.
// HEAD 길이 엔진 계약에 없어 GET 후 cancel — 끝 시험에서 읽은 바이트를 잼(첫 GET 은 몸통을 끝까지 안 읽고 끊는다).
export async function probeTrainRunArtifact(id: number, kind: TrainArtifactKind): Promise<DeResult<null>> {
  let res: Response
  try {
    res = await fetch(trainRunArtifactUrl(id, kind), { cache: "no-store" })
  } catch {
    return unreachable()
  }
  if (res.ok) {
    // 몸통은 읽지 않고 닫는다 — 실제 받기는 앵커가 한다.
    void res.body?.cancel().catch(() => undefined)
    return { kind: "ok", status: res.status, data: null }
  }
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }
  return failureOf(res, body)
}

// 고른 모델 판의 학습 계약(계약 6장). 학습 못 하는 판도 200 이고 trainable=false · reason(낱말)이 온다.
// 엔진의 metadata_form 은 데이터셋 판 메타용이라 화면 형에 넣지 않는다.
export type TrainContractFeature = {
  name: string
  dtype: string
  unit: string | null
  train_min: number | null
  train_max: number | null
  allowed_values: string[] | null
  is_required: boolean
}
export type TrainContractTarget = { name: string; dtype: string | null; labels: string[] | null }
export type TrainContractView = {
  ai_model_version_id: number
  trainable: boolean
  reason: string | null
  algorithm: string | null
  framework: string | null
  problem_type: string | null
  features: TrainContractFeature[]
  target: TrainContractTarget | null
  params: TrainParam[]
  provenance: string | null
}
export const getTrainContract = (versionId: number) => call<TrainContractView>(`model-versions/${versionId}/train-contract`)
