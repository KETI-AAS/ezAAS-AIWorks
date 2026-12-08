// 브라우저에서 부른다. 같은 출처의 /api 중계(model-registrations)만 부른다. AASX 파일을 올리는 길은 없다 — 등록은 허브 인스턴스 키로만 한다.
// 오류는 서비스가 준 코드와 문구를 그대로 둔다(화면이 둘 다 보인다).

import type { DatasetCardBody } from "@/lib/register/dataset-card"
import { parseSummary, type DatasetSummary } from "@/lib/register/dataset-summary"
import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import { slotHeaders, type SlotValues } from "@/lib/register/request-slots"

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
  // 담은 첨부의 파일 이름(0258) — Hub 에 닿았을 때만(null = 닿지 않음 · 옛 응답에는 없다)
  hub_attachment_names?: string[] | null
  // 이 등록이 대신한 업로드 검사 실패 모델 버전 번호(0262) — 대신하지 않았으면 null · 옛 응답 · 주소로 다시 연 결과에는 없다
  superseded?: number | null
  dataset: { ai_dataset_id: number; aid_version_id: number; name: string; version: string; reused: boolean; notes: string[] }
  // 올린 데이터셋 파일이 학습 데이터셋으로 이어졌는지(0245). 파일을 안 올렸으면 null · 옛 응답에는 없다. 화면은 parseTrainingDataset 으로 읽는다(모르는 꼴은 줄 없음).
  training_dataset?: unknown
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

export async function post<T>(url: string, body: BodyInit | undefined, headers: Record<string, string>): Promise<RegResult<T>> {
  let res: Response
  try {
    res = await fetch(url, { method: "POST", headers, body, cache: "no-store" })
  } catch {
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


// AASX 출처는 허브 목록에서 고른 인스턴스 키 하나뿐이다(서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록한다).
export type AasxSource = { hubInstanceKey: string }
// slots: 2 단계 칸 중 서버로 가는 것(데이터셋 제목 · 세부 유형 · 태스크 · 모델 개요 · 키워드 · 공개 범위)의 글 — 어느 칸이 싣고 머리글 이름 · 인코딩이 무엇인지는 request-slots.ts 한 표(칸 목록의 request)다. 비어 있으면 머리글을 보내지 않는다(옛 요청과 같음).
// datasetSha256: 먼저 uploadDataset 으로 올린 학습 데이터셋 파일의 지문(0221) — 칸이 아니라 올린 파일에서 나온다.
export type RegisterInput = AasxSource & {
  modelName: string
  taskType: string
  pythonVersion: string
  bundle: File
  inferenceFields: InferenceFieldsBody
  slots?: SlotValues
  datasetSha256?: string
}

export const registerModel = (i: RegisterInput) =>
  post<Registered>("/api/model-registrations", i.bundle, {
    "Content-Type": "application/zip",
    "X-File-Name": encodeURIComponent(i.bundle.name), // 머리글은 ASCII 만 — UTF-8 퍼센트 인코딩(서비스 _text 가 unquote). 한글 이름을 _ 로 바꾸지 않는다
    "X-Hub-Instance-Key": i.hubInstanceKey,
    "X-Model-Name": encodeURIComponent(i.modelName.trim()),
    "X-Task-Type": encodeURIComponent(i.taskType),
    // 추론 세 칸(입력 종류 · 출력 대상 · 출력 이름)과 각 값의 출처(aas · screen). JSON 을 URL 인코딩한 한 줄.
    "X-Inference-Fields": encodeURIComponent(JSON.stringify(i.inferenceFields)),
    ...(i.pythonVersion ? { "X-Python-Version": i.pythonVersion } : {}),
    // 2 단계 칸이 싣는 머리글(데이터셋 제목 · 세부 유형 · 태스크 · 모델 개요 · 키워드 · 공개 범위): request-slots.ts 표에서. 머리글은 ASCII 만이라 UTF-8 퍼센트 인코딩 · 비면 보내지 않는다.
    ...slotHeaders(i.slots),
    // 학습 데이터셋 파일(0221): 지문은 hex 그대로. 파일 이름은 올리기 요청에만 싣는다(머리글 묶음 16 KB 상한).
    ...(i.datasetSha256 ? { "X-Dataset-Sha256": i.datasetSha256 } : {}),
  })

// 올린 학습 데이터셋 파일(0221). 같은 파일(지문)을 다시 올리면 처음 올린 행을 돌려주므로 fileName 은 처음 이름이다.
export type DatasetUpload = { sha256: string; sizeBytes: number; fileName: string; format: string; storageObjectId: number }
type DatasetUploadBody = { sha256: string; size_bytes: number; file_name: string; format: string; storage_object_id: number }

// 「등록」을 누를 때 등록 요청보다 먼저 부른다. 본문은 파일 그대로(꼴을 가리지 않음) · 이름은 UTF-8 퍼센트 인코딩.
export async function uploadDataset(file: File): Promise<RegResult<DatasetUpload>> {
  const r = await post<DatasetUploadBody>("/api/dataset-uploads", file, {
    "Content-Type": file.type || "application/octet-stream",
    "X-File-Name": encodeURIComponent(file.name),
  })
  if (!r.ok) return r
  const d = r.data
  return { ok: true, data: { sha256: d.sha256, sizeBytes: d.size_bytes, fileName: d.file_name, format: d.format, storageObjectId: d.storage_object_id } }
}

// 파일을 고를 때 안의 요약만 받는다(0234). 서비스는 저장하지 않고 받은 파일을 지운다.
export async function inspectDataset(file: File): Promise<RegResult<DatasetSummary | null>> {
  const r = await post<{ summary?: unknown }>("/api/dataset-uploads", file, {
    "Content-Type": file.type || "application/octet-stream",
    "X-File-Name": encodeURIComponent(file.name),
    "X-Dataset-Inspect-Only": "1",
  })
  return r.ok ? { ok: true, data: parseSummary(r.data?.summary) } : r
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

// 등록이 끝난 뒤 데이터셋 칸의 개요 · 키워드 · 공개 범위를 따로 남긴다(카드 0201). 같은 판에 같은 몸통으로 두 번 불러도 결과가 같다.
// 등록 요청(registerModel)과 머리글은 따로이고, 이 길이 실패해도 등록은 그대로다.
export const saveDatasetCard = (versionId: number, body: DatasetCardBody) =>
  post<{ ai_model_version_id: number; ai_dataset_id: number; status: string }>(
    `/api/model-registrations/${versionId}/dataset-card`,
    JSON.stringify(body),
    { "Content-Type": "application/json" },
  )
