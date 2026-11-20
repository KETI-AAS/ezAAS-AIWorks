import { models } from "@/lib/registry-data"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { withRequestId } from "@/lib/request-id"
import { inferenceReason } from "@/lib/inference/readiness-reason"

// 요청 때마다 읽는다. 연결 값이나 AAS 파일이 바뀌면 바로 따라와야 한다.
export const dynamic = "force-dynamic"

export function GET(request: Request): Promise<Response> {
  return withRequestId(request, "/api/inference-readiness", async (requestId) => {
    const entries = await Promise.all(
      models.map(async (m) => [m.id, await inferenceEntryFor(m.id, requestId)] as const),
    )
    const out: Record<string, { ready: boolean; reason: string | null }> = {}
    for (const [id, entry] of entries) {
      out[id] = { ready: entry.state === "ready", reason: inferenceReason(entry) }
    }
    return Response.json({ models: out }, { headers: { "Cache-Control": "no-store" } })
  })
}
