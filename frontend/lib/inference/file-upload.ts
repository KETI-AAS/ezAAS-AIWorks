// 입력 파일을 Registry 백엔드에 올려 저장 객체 번호를 받는다. 브라우저 전용.
// 올리는 경로 · 본문 모양에 대한 가정은 이 함수 한 곳에만 둔다.

export type UploadResult =
  | { ok: true; storageObjectId: number }
  | { ok: false; code: string; message: string }

export const UPLOAD_UNAVAILABLE = "파일 저장소가 잠시 응답하지 않는다. 파일은 그대로 두었으니 잠시 뒤 다시 시도한다."

export const UPLOAD_ROUTE_MISSING = "파일을 올리는 Registry 경로가 아직 없습니다. 객체 저장소를 설치한 뒤 잇습니다."

const UPLOAD_URL = "/api/inference-inputs"

export async function uploadInputFile(file: File): Promise<UploadResult> {
  let res: Response
  try {
    res = await fetch(UPLOAD_URL, {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-File-Name": encodeURIComponent(file.name),
      },
      body: file,
      cache: "no-store",
    })
  } catch {
    return { ok: false, code: "upload.network", message: "파일을 올리지 못했다. 연결을 확인한 뒤 다시 시도한다." }
  }

  if (res.status === 404 || res.status === 405) {
    return { ok: false, code: "upload.route_missing", message: UPLOAD_ROUTE_MISSING }
  }

  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // JSON 이 아니면 상태만으로 다룬다.
  }
  const rec = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>

  if (res.ok) {
    const id = rec.storage_object_id
    if (typeof id === "number" && Number.isInteger(id) && id > 0) return { ok: true, storageObjectId: id }
    return { ok: false, code: "upload.unexpected_body", message: "파일을 올렸는데 저장 번호를 받지 못했다." }
  }
  const err = (rec.error ?? {}) as { code?: unknown; message?: unknown }
  const fallback = res.status === 503 ? UPLOAD_UNAVAILABLE : "파일을 올리지 못했다."
  return {
    ok: false,
    code: typeof err.code === "string" ? err.code : `upload.http_${res.status}`,
    // 503 은 서비스 · 저장소 · DB 어느 쪽이든 같은 안내로 보인다(재시도 가능).
    message: res.status === 503 ? UPLOAD_UNAVAILABLE : typeof err.message === "string" && err.message ? err.message : fallback,
  }
}
