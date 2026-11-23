// 브라우저에서 부른다. 같은 출처의 /api 중계(aasx-uploads · model-registrations)만 부른다.
// 오류는 서비스가 준 코드와 문구를 그대로 둔다(화면이 둘 다 보인다).

export type DatasetPreview = {
  name: string
  version: string
  problem: string | null
  product_aas_identifier: string | null
  notes: string[]
}
export type AasxUploaded = {
  aasx_sha256: string
  size_bytes: number
  file_name: string
  shell_id: string
  version_label: string | null
  aas_version: string | null
  product_uri: string
  skipped: unknown[]
  dataset: DatasetPreview
}
export type Registered = {
  ai_model_id: number
  ai_model_version_id: number
  aas_composition_id: number
  aas_instance_id: number
  prepare: { job_id: number; status: string } | null
  prepare_error: { code: string; status: number | null } | null
  skipped: unknown[]
  dataset: { ai_dataset_id: number; aid_version_id: number; name: string; version: string; reused: boolean; notes: string[] }
}
// 학습 결과로 한 번에 등록한 응답. already(이미 이어진 학습)는 판 번호만 확실하고 나머지는 비어 있을 수 있다.
export type RegisteredTrain = Partial<Registered> & {
  ai_model_version_id: number
  state: "created" | "resumed" | "already"
}
export type RegError = { status: number; code: string; message: string }
export type RegResult<T> = { ok: true; data: T } | { ok: false; error: RegError }

export async function post<T>(url: string, body: BodyInit | undefined, headers: Record<string, string>): Promise<RegResult<T>> {
  let res: Response
  try {
    res = await fetch(url, { method: "POST", headers, body, cache: "no-store" })
  } catch {
    return { ok: false, error: { status: 0, code: "registration.service_unreachable", message: "서버에 닿지 못했다. 잠시 뒤 다시 시도한다." } }
  }
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }
  if (res.ok) return { ok: true, data: json as T }
  const e = (json as { error?: { code?: string; message?: string } } | null)?.error
  return {
    ok: false,
    error: { status: res.status, code: e?.code ?? `http.${res.status}`, message: e?.message ?? `요청이 실패했다(${res.status})` },
  }
}

// 머리글 값은 ISO-8859-1 만 된다. 파일 이름의 그 밖의 글자는 _ 로 바꾼다.
const asciiName = (name: string) => name.replace(/[^\x20-\x7e]/g, "_")

export const uploadAasx = (file: File) =>
  post<AasxUploaded>("/api/aasx-uploads", file, {
    "Content-Type": "application/octet-stream",
    "X-File-Name": asciiName(file.name),
  })

// AASX 출처는 정확히 하나: 올린 AASX 의 sha256 또는 허브 인스턴스 키(서비스가 Hub 에서 받아 온다).
export type AasxSource = { aasxSha256: string; hubInstanceKey?: undefined } | { hubInstanceKey: string; aasxSha256?: undefined }
export type RegisterInput = AasxSource & { modelName: string; taskType: string; pythonVersion: string; bundle: File }

export const registerModel = (i: RegisterInput) =>
  post<Registered>("/api/model-registrations", i.bundle, {
    "Content-Type": "application/zip",
    "X-File-Name": asciiName(i.bundle.name),
    ...(i.hubInstanceKey !== undefined ? { "X-Hub-Instance-Key": i.hubInstanceKey } : { "X-Aasx-Sha256": i.aasxSha256 }),
    "X-Model-Name": encodeURIComponent(i.modelName.trim()),
    "X-Task-Type": encodeURIComponent(i.taskType),
    ...(i.pythonVersion ? { "X-Python-Version": i.pythonVersion } : {}),
  })

export const retryPrepare = (versionId: number) =>
  post<{ job_id: number; status: string }>(`/api/model-registrations/${versionId}/prepare`, undefined, {})

export type TrainContractSynced = {
  ai_model_version_id: number
  status: "written" | "unchanged" | "not_judged" | "skipped"
  notice: string | null
}

export const syncTrainContract = (versionId: number) =>
  post<TrainContractSynced>(`/api/model-registrations/${versionId}/train-contract`, undefined, {})
