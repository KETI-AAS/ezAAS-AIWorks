// 서버 전용. 등록 서비스로 본문을 읽지 않고 흘리는 중계의 몸통.
import { deDevActorUserId } from "@/lib/de/config"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

import { registryModelRegistryUrl } from "./model-registry-config"

export function registryErrorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

// 브라우저 값 중 forward 에 든 머리글만 넘긴다. X-Actor-User-Id 는 서버 설정값으로만 붙인다.
export function relayToRegistry(request: Request, path: string, forward: readonly string[]): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayBody(request, path, forward, requestId))
}

async function relayBody(request: Request, path: string, forward: readonly string[], requestId: string): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  for (const name of forward) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const len = request.headers.get("content-length")
  if (len) headers.set("content-length", len)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}${path}`, {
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

// 읽기(GET) 중계: 허용한 쿼리 이름만 넘긴다. X-Actor-User-Id 는 서버 설정값으로만 붙인다.
export function relayGetToRegistry(request: Request, path: string, allowedQuery: readonly string[]): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayGetBody(request, path, allowedQuery, requestId))
}

async function relayGetBody(
  request: Request,
  path: string,
  allowedQuery: readonly string[],
  requestId: string,
  method: "GET" | "DELETE" = "GET",
): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)
  const incoming = new URL(request.url).searchParams
  const query = new URLSearchParams()
  for (const name of allowedQuery) {
    const v = incoming.get(name)
    if (v !== null) query.set(name, v)
  }
  const qs = query.toString()
  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}${path}${qs ? `?${qs}` : ""}`, {
      method,
      headers,
      signal: request.signal,
      cache: "no-store",
    })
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

// 지우기(DELETE) 중계(0254): 허용한 쿼리 이름만 넘긴다. 본문 없음. X-Actor-User-Id 는 서버 설정값으로만 붙인다 — 관리자 판정은 등록 서비스가 한다.
export function relayDeleteToRegistry(request: Request, path: string, allowedQuery: readonly string[]): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayGetBody(request, path, allowedQuery, requestId, "DELETE"))
}

// 파일 내려받기(GET) 중계(0221): 서비스가 흘려 주는 파일을 메모리에 모으지 않고 그대로 브라우저로 흘린다.
// 브라우저로 넘기는 머리글은 아래 넷뿐이다(오류 몸통도 content-type 으로 알린다). X-Actor-User-Id 는 서버 설정값으로만 붙인다.
// x-content-type-options(0258): 서비스가 주석 파일에 nosniff 를 붙인다 — 브라우저가 내용을 보고 꼴을 바꾸지 않게 그대로 넘긴다
export const DOWNLOAD_RESPONSE_HEADERS = ["content-type", "content-disposition", "content-length", "x-content-sha256", "x-content-type-options"] as const

export function relayDownload(request: Request, path: string): Promise<Response> {
  return withRequestId(request, `/api${path}`, (requestId) => relayDownloadBody(request, path, requestId))
}

async function relayDownloadBody(request: Request, path: string, requestId: string): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)
  try {
    const upstream = await fetch(`${registryModelRegistryUrl()}${path}`, {
      method: "GET",
      headers,
      signal: request.signal,
      cache: "no-store",
    })
    const out = new Headers({ "Cache-Control": "no-store" })
    for (const name of DOWNLOAD_RESPONSE_HEADERS) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return registryErrorResponse(503, "registration.service_unreachable", "모델 등록 서버에 연결하지 못했습니다", true)
  }
}
