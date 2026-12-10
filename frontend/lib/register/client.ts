// 브라우저에서 부른다. 같은 출처의 /api 중계(model-registrations)만 부른다. AASX 파일을 올리는 길은 없다 — 등록은 허브 인스턴스 키로만 한다.
// 오류는 서비스가 준 코드와 문구를 그대로 둔다(화면이 둘 다 보인다).

import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import type { Visibility } from "@/lib/register/visibility-word"

export type HubAttachments = { packed: number; unmatched: number; unmatched_reasons?: Record<string, number> }
export type Registered = {
  ai_model_id: number
  ai_model_version_id: number
  aas_composition_id: number
  aas_instance_id: number
  prepare: { job_id: number; status: string } | null
  prepare_error: { code: string; status: number | null } | null
  skipped: unknown[]
  // 서비스가 AASX 를 어디서 얻었나(mirror = 서버2 사본으로 만듦 · mirror+hub = 같은 포장에 Hub 첨부를 보탬 · upload = 올린 파일)와 저장한(우리 포장) AASX 의 해시 · 크기(카드 0155).
  // 옛 응답에는 없다(옛 값 hub = Hub 에서 받음). hub_attachments 는 Hub 에 닿았을 때만(null = 닿지 않음) — 못 담은 까닭 낱말(not_in_hub_aasx · ambiguous_name)별 수가 reasons 에 있다.
  aasx_source?: "hub" | "mirror" | "mirror+hub" | "upload"
  aasx_sha256?: string
  aasx_size_bytes?: number
  hub_attachments?: HubAttachments | null
  // title(0296): 이번 등록의 2단계 제목(서비스가 trim · 없으면 null). 주소로 다시 연 결과 · 옛 서비스는 칸이 없다
  dataset: { ai_dataset_id: number; aid_version_id: number; name: string; version: string; reused: boolean; notes: string[]; title?: string | null }
  // 주소로 다시 연 결과(등록 행에서 다시 만든 꼴)면 true — 등록 요청의 응답에만 있던 값(읽기 알림 · 이미 있던 데이터셋 · 메모)은 없다(카드 0161)
  from_row?: true
}
// 학습 결과로 한 번에 등록한 응답. already(이미 이어진 학습)는 판 번호만 확실하고 나머지는 비어 있을 수 있다.
export type RegisteredTrain = Partial<Registered> & {
  ai_model_version_id: number
  state: "created" | "resumed" | "already"
}
// reason: 서비스가 주는 밑 까닭 낱말(예 hub_login_failed) — 화면 글에는 쓰지 않고 구별에만 쓴다
export type RegError = { status: number; code: string; message: string; reason?: string }
export type RegResult<T> = { ok: true; data: T } | { ok: false; error: RegError }

// 응답이 시간 상한(signal)을 넘긴 부름의 오류 낱말 · 글(registry 0302). 화면은 글을 그대로 보인다.
export const TIMEOUT_CODE = "registration.timeout"
export const TIMEOUT_MESSAGE = "응답이 늦습니다"

// signal: 시간 상한(선택). 넘기면 { code: TIMEOUT_CODE } 로 끝난다 — 부르는 쪽이 멈춰 기다리지 않게.
export async function post<T>(url: string, body: BodyInit | undefined, headers: Record<string, string>, signal?: AbortSignal): Promise<RegResult<T>> {
  let res: Response
  try {
    res = await fetch(url, { method: "POST", headers, body, cache: "no-store", ...(signal ? { signal } : {}) })
  } catch {
    if (signal?.aborted) return { ok: false, error: { status: 0, code: TIMEOUT_CODE, message: TIMEOUT_MESSAGE } }
    return { ok: false, error: { status: 0, code: "registration.service_unreachable", message: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요." } }
  }
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }
  if (res.ok) return { ok: true, data: json as T }
  const e = (json as { error?: { code?: string; message?: string; reason?: string } } | null)?.error
  return {
    ok: false,
    error: {
      status: res.status,
      code: e?.code ?? `http.${res.status}`,
      message: e?.message ?? `요청이 실패했습니다(${res.status})`,
      ...(typeof e?.reason === "string" ? { reason: e.reason } : {}),
    },
  }
}

// 머리글 값은 ISO-8859-1 만 된다. 파일 이름의 그 밖의 글자는 _ 로 바꾼다.
const asciiName = (name: string) => name.replace(/[^\x20-\x7e]/g, "_")

// AASX 출처는 허브 목록에서 고른 인스턴스 키 하나뿐이다(서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록한다).
export type AasxSource = { hubInstanceKey: string }
// datasetTitle: 등록 2단계 데이터셋 제목(선택). 서비스는 AAS 에 데이터셋 이름이 없을 때만 그 값을 저장 이름으로 쓴다(0172 ①).
// datasetSha256: 먼저 uploadDataset 으로 올린 학습 데이터셋 파일의 지문(registry 0267 — 우리 화면 09ba2fc 의 0221 과 같은 머리글).
// visibility: AI 페어 공개 범위(registry 0302) — 서비스 낱말(public · private). 없으면 머리글을 보내지 않는다(옛 요청과 같음).
export type RegisterInput = AasxSource & { modelName: string; taskType: string; pythonVersion: string; bundle: File; inferenceFields: InferenceFieldsBody; datasetTitle?: string; datasetSha256?: string; visibility?: Visibility | null }

export const registerModel = (i: RegisterInput) =>
  post<Registered>("/api/model-registrations", i.bundle, {
    "Content-Type": "application/zip",
    "X-File-Name": asciiName(i.bundle.name),
    "X-Hub-Instance-Key": i.hubInstanceKey,
    "X-Model-Name": encodeURIComponent(i.modelName.trim()),
    "X-Task-Type": encodeURIComponent(i.taskType),
    // 추론 세 칸(입력 종류 · 출력 대상 · 출력 이름)과 각 값의 출처(aas · screen). JSON 을 URL 인코딩한 한 줄.
    "X-Inference-Fields": encodeURIComponent(JSON.stringify(i.inferenceFields)),
    ...(i.pythonVersion ? { "X-Python-Version": i.pythonVersion } : {}),
    // X-Model-Name 과 같이 UTF-8 퍼센트 인코딩(머리글은 ASCII 만) · 비었으면 보내지 않는다(옛 요청과 같음)
    ...(i.datasetTitle?.trim() ? { "X-Dataset-Title": encodeURIComponent(i.datasetTitle.trim()) } : {}),
    ...(i.datasetSha256 ? { "X-Dataset-Sha256": i.datasetSha256 } : {}),
    ...(i.visibility ? { "X-Visibility": i.visibility } : {}),
  })

// 데이터셋 공개 범위 저장(registry 0302) — 등록 201 뒤 한 번 더 부른다. 서비스가 그 등록의 dataset_card 를 통째로 덮는다(v1 은 개요 · 키워드를 보내지 않음).
// 데이터셋이 없거나 「미정」 이면 409 registration.no_dataset. 15초 안에 답이 없으면 TIMEOUT_CODE(a8 12-10 — 결과 화면이 「저장 중」 에 멈추지 않게).
export const DATASET_CARD_TIMEOUT_MS = 15_000
export const saveDatasetVisibility = (versionId: number, visibility: Visibility, timeoutMs: number = DATASET_CARD_TIMEOUT_MS) =>
  post<{ ai_model_version_id: number; ai_dataset_id: number; status: string }>(
    `/api/model-registrations/${versionId}/dataset-card`,
    JSON.stringify({ visibility }),
    { "Content-Type": "application/json" },
    AbortSignal.timeout(timeoutMs),
  )

// 학습 데이터셋 파일 올리기(registry 0267 — 우리 화면 09ba2fc lib/register/client.ts uploadDataset 그대로).
// 서비스가 지문을 열쇠로 저장하고 그 지문을 돌려준다 — 등록 요청이 X-Dataset-Sha256 으로 싣는다.
export type DatasetUpload = { sha256: string; sizeBytes: number; fileName: string; format: string; storageObjectId: number }
type DatasetUploadBody = { sha256: string; size_bytes: number; file_name: string; format: string; storage_object_id: number }

export async function uploadDataset(file: File): Promise<RegResult<DatasetUpload>> {
  const r = await post<DatasetUploadBody>("/api/dataset-uploads", file, {
    "Content-Type": file.type || "application/octet-stream",
    "X-File-Name": encodeURIComponent(file.name),
  })
  if (!r.ok) return r
  const d = r.data
  return { ok: true, data: { sha256: d.sha256, sizeBytes: d.size_bytes, fileName: d.file_name, format: d.format, storageObjectId: d.storage_object_id } }
}

export const retryPrepare = (versionId: number) =>
  post<{ job_id: number; status: string }>(`/api/model-registrations/${versionId}/prepare`, undefined, {})

export type TrainContractSynced = {
  ai_model_version_id: number
  status: "written" | "unchanged" | "not_judged" | "skipped"
  notice: string | null
}

export const syncTrainContract = (versionId: number) =>
  post<TrainContractSynced>(`/api/model-registrations/${versionId}/train-contract`, undefined, {})

// 엔진이 어긋남을 찾은 칸을 사람이 고친 값을 저장한다(0152). 본문은 buildSaveBody 가 만든 {"fields": {…}}. 다시 준비는 retryPrepare 로 따로 부른다.
export const saveOverrides = (versionId: number, body: unknown) =>
  post<{ ai_model_version_id: number; fields: string[]; status: string }>(
    `/api/model-registrations/${versionId}/overrides`,
    JSON.stringify(body),
    { "Content-Type": "application/json" },
  )
