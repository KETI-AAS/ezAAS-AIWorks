// 서버 전용. 저장된 파일 목록 — RegistryEngine GET /storage-objects?ref_table&ref_id. 읽지 못하면 null(칸을 그리지 않음).
import type { StoredFile } from "@/lib/data-source/contract"

import { engineGet } from "./engine-get"

export type RefTable = "model_version" | "dataset_version"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** 응답 한 줄 → 화면 꼴. 칸 이름 바꿈: file_name→name · bucket_name→bucket · object_key→key · size_bytes→sizeBytes · created_at→createdAt · used_by[].label→usedBy. 꼴이 틀리면 null. */
export function toStoredFile(v: unknown): (StoredFile & { id: number }) | null {
  const r = rec(v)
  if (!r) return null
  const { storage_object_id: id, file_name: name, bucket_name: bucket, object_key: key, size_bytes: size } = r
  if (typeof id !== "number" || typeof name !== "string" || typeof bucket !== "string" || typeof key !== "string" || typeof size !== "number") return null
  const used = Array.isArray(r.used_by) ? r.used_by : []
  return {
    id,
    name,
    bucket,
    key,
    sizeBytes: size,
    createdAt: typeof r.created_at === "string" ? r.created_at : "—", // 날짜를 지어내지 않는다
    usedBy: used.flatMap((u) => (typeof rec(u)?.label === "string" ? [rec(u)!.label as string] : [])),
  }
}

/** 판 번호마다 한 번씩 읽어 storage_object_id 로 겹침을 없앤다. 한 번이라도 못 읽거나 꼴이 틀리면 null. 읽었는데 없으면 []. */
export async function storedFiles(refTable: RefTable, versionIds: number[]): Promise<StoredFile[] | null> {
  const replies = await Promise.all(versionIds.map((id) => engineGet("registry", `/storage-objects?ref_table=${refTable}&ref_id=${id}`)))
  const seen = new Map<number, StoredFile>()
  for (const r of replies) {
    const items = rec(r?.body)?.items
    if (!r || r.status !== 200 || !Array.isArray(items)) return null
    for (const it of items) {
      const f = toStoredFile(it)
      if (!f) return null
      const { id, ...file } = f
      seen.set(id, file)
    }
  }
  return [...seen.values()]
}
