import { isRegistryEngineLive } from "@/lib/config"
import { models } from "@/lib/registry-data"
import { modelEntryId } from "@/lib/registry/catalog-ids"
import { representativeVersionId } from "@/lib/registry/model-links"
import { listCatalogModels } from "@/lib/registry/catalog"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { withRequestId } from "@/lib/request-id"
import { inferenceReason, type InferenceEntry } from "@/lib/inference/readiness-reason"

// 요청 때마다 읽는다. 연결 값이나 AAS 파일이 바뀌면 바로 따라와야 한다.
export const dynamic = "force-dynamic"

export function GET(request: Request): Promise<Response> {
  return withRequestId(request, "/api/inference-readiness", async (requestId) => {
    // 견본 모델 + 진짜 모델(등록 서비스 읽기 길의 모든 모델). 짝 · AAS 가 없는 모델은 등록 행이 없어 묻지 않고 연결 안 됨이다.
    // 등록 서비스에 닿지 못하면 견본만.
    const real = await listCatalogModels()
    const realModels = real.kind === "ok" ? real.data : []
    const entries = await Promise.all([
      // 라이브(DB 연결)에서는 예시 모델을 보지 않는다.
      ...(isRegistryEngineLive() ? [] : models).map(async (m) => [m.id, await inferenceEntryFor(m.id, requestId)] as const),
      ...realModels.map(async (m) => {
        const id = modelEntryId(representativeVersionId(m))
        const entry: InferenceEntry = m.pair ? await inferenceEntryFor(id, requestId) : { state: "no_binding" }
        return [id, entry] as const
      }),
    ])
    const out: Record<string, { ready: boolean; reason: string | null }> = {}
    for (const [id, entry] of entries) {
      out[id] = { ready: entry.state === "ready", reason: inferenceReason(entry) }
    }
    return Response.json({ models: out }, { headers: { "Cache-Control": "no-store" } })
  })
}
