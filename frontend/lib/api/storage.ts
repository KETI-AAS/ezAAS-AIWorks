/**
 * 저장소 둘러보기(브라우저에서 부른다). 같은 출처의 /api/storage 중계만 부르고, 중계가 capability-discovery 로 넘긴다.
 * 읽기만 한다 — AI Works 테이블 storage_object 행과 RustFS 버킷 · 객체 목록, 그리고 내려받기 주소.
 */

export type StorageRef = { table: string; column: string; id: number; label: string }

export type StorageObject = {
  storage_object_id: number
  bucket_name: string
  object_key: string
  file_name: string
  object_type: string | null
  size_bytes: number
  content_hash: string | null
  content_type: string | null
  created_at: string | null
  created_by_app_user_id: number | null
  used_by: StorageRef[]
}

export type StorageBucket = { name: string; created_at: string | null; object_count: number; size_bytes: number; truncated: boolean }

export type BucketObject = { key: string; size_bytes: number; last_modified: string | null; storage_object_id: number | null }

export type BucketListing = { bucket: string; prefix: string; items: BucketObject[]; truncated: boolean }

export type Loaded<T> = { ok: true; data: T } | { ok: false; message: string }

async function getJson<T>(path: string, signal?: AbortSignal): Promise<Loaded<T>> {
  try {
    const res = await fetch(path, { cache: "no-store", signal })
    const body = (await res.json().catch(() => null)) as unknown
    if (!res.ok) {
      const err = (body as { error?: { message?: string; code?: string } } | null)?.error
      return { ok: false, message: err?.message ? `${err.message} (${err.code ?? res.status})` : `읽지 못했습니다 (${res.status})` }
    }
    return { ok: true, data: body as T }
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e
    return { ok: false, message: "저장소 서비스에 연결하지 못했습니다." }
  }
}

export function listStorageObjects(
  q: { bucket?: string; refTable?: string; refId?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<Loaded<{ items: StorageObject[] }>> {
  const p = new URLSearchParams()
  if (q.bucket) p.set("bucket", q.bucket)
  if (q.refTable) p.set("ref_table", q.refTable)
  if (q.refId !== undefined) p.set("ref_id", String(q.refId))
  if (q.limit !== undefined) p.set("limit", String(q.limit))
  const qs = p.toString()
  return getJson(`/api/storage/objects${qs ? `?${qs}` : ""}`, signal)
}

export function listBuckets(signal?: AbortSignal): Promise<Loaded<{ items: StorageBucket[] }>> {
  return getJson("/api/storage/buckets", signal)
}

export function listBucketObjects(bucket: string, prefix = "", signal?: AbortSignal): Promise<Loaded<BucketListing>> {
  const p = new URLSearchParams({ prefix, limit: "500" })
  return getJson(`/api/storage/buckets/${encodeURIComponent(bucket)}/objects?${p}`, signal)
}

export const storageObjectDownloadUrl = (id: number) => `/api/storage/objects/${id}/content`
export const bucketObjectDownloadUrl = (bucket: string, key: string) =>
  `/api/storage/buckets/${encodeURIComponent(bucket)}/object?${new URLSearchParams({ key })}`

export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return "—"
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v >= 10 ? 0 : 1)} ${units[i]}`
}

export function formatTime(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("ko-KR", { hour12: false })
}
