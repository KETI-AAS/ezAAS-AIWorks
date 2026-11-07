import { deDevActorUserId } from "@/lib/de/config"
import { registryModelRegistryUrl } from "@/lib/registry/model-registry-config"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 브라우저 값 중 이것만 넘긴다. X-Actor-User-Id 는 서버 설정값으로만 붙인다.
const FORWARD_REQUEST_HEADERS = [
  "content-type",
  "x-file-name",
  "x-hub-instance-key",
  "x-model-name",
  "x-task-type",
  "x-python-version",
]

function errorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

// 본문(모델 묶음 zip)은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
export async function POST(request: Request): Promise<Response> {
  const headers = new Headers()
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const len = request.headers.get("content-length")
  if (len) headers.set("content-length", len)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}/model-registrations`, {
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
    return errorResponse(503, "registration.service_unreachable", "모델 등록 서비스에 닿지 못했다", true)
  }
}
