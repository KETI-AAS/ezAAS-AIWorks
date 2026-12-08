import { registryErrorResponse, relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 저장소 둘러보기 중계(capability-discovery routes/storage.py). 읽기만 — 쓰기 · 지우기 길은 없다.
//   /api/storage/objects(?bucket · ref_table · ref_id · limit)   → GET /storage-objects
//   /api/storage/objects/<번호>(/content)                         → GET /storage-objects/<번호>(/content)
//   /api/storage/buckets                                         → GET /storage/buckets
//   /api/storage/buckets/<버킷>/objects(?prefix · limit)          → GET /storage/buckets/<버킷>/objects
//   /api/storage/buckets/<버킷>/object?key=                       → GET /storage/buckets/<버킷>/object
const OBJECTS = /^objects(\/[1-9][0-9]{0,17}(\/content)?)?$/
const BUCKETS = /^buckets(\/[a-z0-9][a-z0-9.-]{1,62}\/(objects|object))?$/

export async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params
  const joined = path.join("/")
  if (OBJECTS.test(joined)) {
    return relayGetToRegistry(request, `/storage-${joined}`, ["bucket", "ref_table", "ref_id", "limit"])
  }
  if (BUCKETS.test(joined)) {
    return relayGetToRegistry(request, `/storage/${joined}`, ["prefix", "limit", "key"])
  }
  return registryErrorResponse(404, "storage.not_found", "없는 경로이다", false)
}
