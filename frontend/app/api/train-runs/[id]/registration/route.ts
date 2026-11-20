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

// 학습 결과로 모델 판을 한 번에 등록한다. 이름 · 종류만 브라우저 값이고 X-Actor-User-Id 는 서버 설정값으로만 붙인다.
export function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return withRequestId(request, "/api/train-runs/:id/registration", (requestId) => register(request, ctx, requestId))
}

async function register(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
  requestId: string,
): Promise<Response> {
  const { id } = await params
  if (!/^[1-9][0-9]*$/.test(id)) {
    return errorResponse(400, "registration.bad_request", "학습 잡 번호가 올바르지 않다", false)
  }
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  for (const name of ["x-model-name", "x-task-type"]) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}/train-runs/${id}/registration`, {
      method: "POST",
      headers,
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
