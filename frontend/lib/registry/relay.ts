// 출처: develop 535096b frontend/lib/registry/relay.ts
// 서버 전용. 등록 서비스로 본문을 읽지 않고 흘리는 중계의 몸통.
import { registryEngineUrl } from "@/lib/config"
import { setServerActor } from "./actor-header"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export function registryErrorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

// 브라우저 값 중 forward 에 든 머리글만 넘긴다. X-Actor-User-Id 는 서버 설정값으로만 붙인다.
// rewrite: 넘길 머리글이 다 모인 뒤 서버가 한 번 더 고치는 자리(없으면 그대로). 예: Hub 항목을 먼저 올린 AASX 로 바꾸는 등록(쓰기 6).
export function relayToRegistry(
  request: Request,
  path: string,
  forward: readonly string[],
  rewrite?: (headers: Headers) => void,
): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayBody(request, path, forward, requestId, rewrite))
}

async function relayBody(
  request: Request,
  path: string,
  forward: readonly string[],
  requestId: string,
  rewrite?: (headers: Headers) => void,
): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  for (const name of forward) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const len = request.headers.get("content-length")
  if (len) headers.set("content-length", len)
  setServerActor(headers, "registry")
  rewrite?.(headers)

  try {
    const upstream = await fetch(`${registryEngineUrl()}${path}`, {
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
    return registryErrorResponse(503, "registration.service_unreachable", "모델 등록 서버에 연결하지 못했습니다", true)
  }
}

// 읽기(GET) 중계: 허용한 쿼리 이름만 넘긴다. 내려받기(저장소 객체)도 이 길이라 content-disposition · content-length 를 돌려준다. X-Actor-User-Id 는 서버 설정값으로만 붙인다.
export function relayGetToRegistry(request: Request, path: string, allowedQuery: readonly string[]): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayGetBody(request, path, allowedQuery, requestId))
}

async function relayGetBody(request: Request, path: string, allowedQuery: readonly string[], requestId: string): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  setServerActor(headers, "registry")
  const incoming = new URL(request.url).searchParams
  const query = new URLSearchParams()
  for (const name of allowedQuery) {
    const v = incoming.get(name)
    if (v !== null) query.set(name, v)
  }
  const qs = query.toString()
  try {
    const upstream = await fetch(`${registryEngineUrl()}${path}${qs ? `?${qs}` : ""}`, {
      method: "GET",
      headers,
      signal: request.signal,
      cache: "no-store",
    })
    const out = new Headers({ "Cache-Control": "no-store" })
    for (const name of ["content-type", "retry-after", "content-disposition", "content-length"]) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return registryErrorResponse(503, "registration.service_unreachable", "모델 등록 서버에 연결하지 못했습니다", true)
  }
}
