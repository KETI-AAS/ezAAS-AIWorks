// 출처: develop 535096b frontend/lib/deploy-engine/client.ts · 바꿈: 계약(lib/data-source/contract.ts)에 이미 옮겨 둔 타입 33개의 정의를 지우고 거기서 가져와 다시 내보냄(내용 같음 확인) · 나머지 함수는 그대로
// 브라우저에서 부른다. 같은 출처의 /api/deploy-engine/... 중계만 부르고 DeployEngine 주소는 모른다.
import type {
  DeployEngineFail,
  DeployEngineOk,
  DeployEngineResult,
  DeployEngineWait,
  EngineRuntime,
  InferenceResultBody,
  InferenceResultFile,
  InputContractFeature,
  InputContractLimits,
  InputContractView,
  JobAccepted,
  JobBody,
  ModelVersionStatus,
  OutputContractItem,
  PredictAccepted,
  PredictResponse,
  PrepareInfo,
  Readiness,
  ReadinessConflict,
  ReadinessMissing,
  ReadyDatasetItem,
  ReadyDatasetPage,
  ResultList,
  ResultListItem,
  ReviewInfo,
  ServingAccepted,
  TrainAlgorithm,
  TrainAlgorithmList,
  TrainContractFeature,
  TrainContractTarget,
  TrainContractView,
  TrainMetric,
  TrainParam,
  TrainRunBody,
} from "@/lib/data-source/contract"

// 팀 부품(components/deploy-engine/*)이 이 파일에서 타입을 가져간다 — 계약으로 옮긴 타입을 그대로 다시 내보낸다(12-18 합침).
export type {
  DeployEngineFail,
  DeployEngineOk,
  DeployEngineResult,
  DeployEngineWait,
  EngineRuntime,
  InferenceResultBody,
  InferenceResultFile,
  InputContractFeature,
  InputContractLimits,
  InputContractView,
  JobAccepted,
  JobBody,
  ModelVersionStatus,
  OutputContractItem,
  PredictAccepted,
  PredictResponse,
  PrepareInfo,
  Readiness,
  ReadinessConflict,
  ReadinessMissing,
  ReadyDatasetItem,
  ReadyDatasetPage,
  ResultList,
  ResultListItem,
  ReviewInfo,
  ServingAccepted,
  TrainAlgorithm,
  TrainAlgorithmList,
  TrainContractFeature,
  TrainContractTarget,
  TrainContractView,
  TrainMetric,
  TrainParam,
  TrainRunBody,
} from "@/lib/data-source/contract"
import type { OutputPage } from "@/lib/training/output-lines"
import type { TrainRunReport } from "@/lib/training/report-body"
import { messageForError } from "./messages"
import { predictBody } from "./predict-body"

export type { TrainRunReport } from "@/lib/training/report-body"

const BASE = "/api/deploy-engine"
const DEFAULT_RETRY_SECONDS = 5


// 올리기 잡 상태(GET /prep-jobs/{id}). 상태: queued · running · succeeded · failed.
export type PrepJobBody = {
  job_id: number
  kind?: string
  status: string
  // detail: 엔진이 까닭 낱말을 내보내면 오는 칸. 지금 엔진은 code · message 만 준다(DB 에는 error_detail 로 저장된다).
  error?: { code?: string; message?: string; detail?: unknown } | null
  provenance?: string | null
  // 기다리는 잡에만 오는 대략의 순번 · 다시 시도 칸. 옛 엔진은 없다.
  queue_position?: number | null
  attempt?: number | null
  max_attempts?: number | null
  heartbeat_at?: string | null
  started_at?: string | null
  finished_at?: string | null
}



function retrySeconds(header: string | null): number {
  const n = header === null ? NaN : Number(header)
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_RETRY_SECONDS
}

// 엔진에 연결하지 못했을 때의 옮김. call 과 파일 열기가 같이 쓴다.
function unreachable(): DeployEngineWait {
  return {
    kind: "wait",
    retryAfterSeconds: DEFAULT_RETRY_SECONDS,
    code: "relay.deploy_engine_unreachable",
    message: messageForError("relay.deploy_engine_unreachable", 503),
  }
}

// 성공이 아닌 응답(상태 · 읽은 본문)을 DeployEngineWait(503) 또는 DeployEngineFail 로 옮긴다.
function failureOf(res: Response, body: unknown): DeployEngineWait | DeployEngineFail {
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

async function call<T>(path: string, init?: RequestInit): Promise<DeployEngineResult<T>> {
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

// 0343: 판 상태 응답의 runtime 칸 — 엔진이 이 판을 실제로 실행하는 환경. 옛 엔진은 칸이 없고, 없으면 null 과 같다.
export type ModelVersionDetail = ModelVersionStatus & { runtime?: EngineRuntime | null }
export const getModelVersion = (id: number) => call<ModelVersionDetail>(`model-versions/${id}`)

// 확인 필요 판 승인 · 거절(계약 3장). 둘 다 200 에 {ai_model_version_id, review}. 거절은 까닭 글이 필수다(없으면 DeployEngine 이 400).
export type ReviewDecisionBody = { ai_model_version_id: number; review: ReviewInfo }

export const approveReview = (id: number) => call<ReviewDecisionBody>(`model-versions/${id}/review/approve`, { method: "POST" })

export const rejectReview = (id: number, reason: string) =>
  call<ReviewDecisionBody>(`model-versions/${id}/review/reject`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  })

export const wakeModel = (id: number) =>
  call<ServingAccepted>(`model-versions/${id}/wake`, { method: "POST" })

export const sleepModel = (id: number) =>
  call<ServingAccepted>(`model-versions/${id}/sleep`, { method: "POST" })

// 새 경로를 DeployEngine 이 아직 주지 않을 때(404)를 가르는 말. 화면은 한 줄로 알리고 계속 쓴다.
// DeployEngine 이 실제로 "없다"고 답한 코드는 길이 없는 것이 아니다. 길이 없으면 코드 없는 404(http.404)로 온다.
const REAL_NOT_FOUND = new Set([
  "inference.result_not_found",
  "inference.result_file_missing",
  "inference.result_file_gone",
  "model_version.not_found",
  "job.not_found",
])
export const isNotServed = (r: DeployEngineResult<unknown>) => r.kind === "error" && r.status === 404 && !REAL_NOT_FOUND.has(r.code)

// Idempotency-Key 는 한 번 누를 때마다 하나. 옛 DeployEngine 은 무시한다.
export const predict = (id: number, compositionId: number, rows: Record<string, unknown>[], idempotencyKey?: string) =>
  call<PredictResponse | PredictAccepted>(`model-versions/${id}/predict`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: predictBody(compositionId, rows),
  })

// 파일 입력. 파일은 먼저 올려 저장 객체 번호를 받고(file-upload.ts), 여기서는 그 번호만 보낸다.
// 이 경로의 본문 모양은 DeployEngine 계획에 따른 것이라 바뀌면 이 함수만 고친다. 답은 predict 와 같다.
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
// 올리기 잡의 프로그램 출력 줄(출처: build · trial · engine). 학습 · 추론 줄과 같은 쪽 꼴이다.
export const getPrepJobLogs = (id: number, after: number) => call<OutputPage>(`prep-jobs/${id}/logs?after=${after}&limit=2000`)

export const getInferenceJob = (id: number) => call<JobBody>(`inference-jobs/${id}`)
export const getJobResult = (id: number) => call<{ result_id: number; provenance?: string | null }>(`inference-jobs/${id}/result`)
// 큰 추론의 프로그램 출력 줄. 꼴은 학습 줄 api 와 같다(scope 는 요청에 붙은 줄만).
export const getInferenceJobLogs = (id: number, after: number) => call<OutputPage>(`inference-jobs/${id}/logs?after=${after}&limit=2000`)
export const cancelInferenceJob = (id: number) => call<JobAccepted>(`inference-jobs/${id}/cancel`, { method: "POST" })
export const getInferenceResult = (id: number) => call<InferenceResultBody>(`inference-results/${id}`)
export const inferenceResultFileUrl = (id: number) => `${BASE}/inference-results/${id}/file`

// 결과 파일(JSON 배열)을 흘려 받는다. 몸통을 모으지 않고 스트림 그대로 준다. 실패는 call 과 같은 옮김.
export async function openInferenceResultFile(id: number): Promise<DeployEngineResult<ReadableStream<Uint8Array>>> {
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

// 작업 목록(관리자). 서버의 /api/admin/jobs 를 부른다. DeployEngine 이 아직 경로를 주지 않으면 isNotServed 로 가른다.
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

export const cancelTrainRun = (id: number) => call<JobAccepted>(`train-runs/${id}/cancel`, { method: "POST" })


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
// 프로그램 출력 줄(계약 7장): 쌓인 줄은 줄 api, 새 줄은 상태 흐름과 같은 길에 log=true 로 받는다.
export const getTrainRunLogs = (id: number, after: number) => call<OutputPage>(`train-runs/${id}/logs?after=${after}&limit=2000`)
export const trainRunLogEventsUrl = (id: number, after: number) => `${BASE}/train-runs/${id}/events?log=true&log_after=${after}`
export const getTrainRunReport = (id: number) => call<TrainRunReport>(`train-runs/${id}/report`)
export const trainRunModelFileUrl = (id: number) => `${BASE}/train-runs/${id}/model-file`
export type TrainArtifactKind = "bundle" | "aasx"
export const trainRunArtifactUrl = (id: number, kind: TrainArtifactKind) => `${BASE}/train-runs/${id}/artifacts/${kind}`

// 받기 전에 머리글만 본다. 정리됨 · 저장소 안 닿음이면 오류 몸통이 파일로 받아지지 않게 먼저 알린다.
// HEAD 길이 엔진 계약에 없어 GET 후 cancel — 끝 시험에서 읽은 바이트를 잼(첫 GET 은 몸통을 끝까지 안 읽고 끊는다).
export async function probeTrainRunArtifact(id: number, kind: TrainArtifactKind): Promise<DeployEngineResult<null>> {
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

export const getTrainContract = (versionId: number) => call<TrainContractView>(`model-versions/${versionId}/train-contract`)
