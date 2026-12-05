import { deDevActorUserId } from "@/lib/de/config"
import { registryModelRegistryUrl } from "@/lib/registry/model-registry-config"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function errorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

// 등록이 끝난 뒤 데이터셋 개요 · 키워드 · 공개 범위를 등록 서비스에 넘긴다(본문 {"summary", "keywords", "visibility"} 그대로). X-Actor-User-Id 는 서버 설정값으로만 붙인다.
export function POST(request: Request, ctx: { params: Promise<{ versionId: string }> }): Promise<Response> {
  return withRequestId(request, "/api/model-registrations/:id/dataset-card", (requestId) => call(request, ctx, requestId))
}

async function call(request: Request, { params }: { params: Promise<{ versionId: string }> }, requestId: string): Promise<Response> {
  const { versionId } = await params
  if (!/^[1-9][0-9]*$/.test(versionId)) {
    return errorResponse(400, "registration.bad_request", "모델 판 번호가 올바르지 않다", false)
  }
  const headers = new Headers({ "content-type": "application/json" })
  headers.set(REQUEST_ID_HEADER, requestId)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}/model-registrations/${versionId}/dataset-card`, {
      method: "POST",
      headers,
      body: await request.text(),
      cache: "no-store",
    })
    const out = new Headers({ "Cache-Control": "no-store" })
    for (const name of ["content-type", "retry-after"]) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return errorResponse(503, "registration.service_unreachable", "모델 등록 서비스에 닿지 못했다", true)
  }
}
