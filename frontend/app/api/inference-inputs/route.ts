import { deDevActorUserId } from "@/lib/de/config"
import { registryInputsUrl } from "@/lib/inference/inputs-config"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 브라우저 값 중 이것만 넘긴다. X-Actor-User-Id 는 서버 설정값으로, X-Request-ID 는 검사한 값으로만 붙인다.
const FORWARD_REQUEST_HEADERS = ["content-type", "x-file-name"]

function errorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

// 본문은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
export function POST(request: Request): Promise<Response> {
  return withRequestId(request, "/api/inference-inputs", (requestId) => storeInput(request, requestId))
}

async function storeInput(request: Request, requestId: string): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const len = request.headers.get("content-length")
  if (len) headers.set("content-length", len)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    const upstream = await fetch(`${registryInputsUrl()}/inference-inputs`, {
      method: "POST",
      headers,
      body: request.body,
      duplex: "half",
      signal: request.signal,
      cache: "no-store",
    } as RequestInit & { duplex: "half" })
    const out = new Headers({ "Cache-Control": "no-store" })
    for (const name of ["content-type", "retry-after"]) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return errorResponse(503, "input.service_unreachable", "파일 저장 서비스에 닿지 못했다", true)
  }
}
