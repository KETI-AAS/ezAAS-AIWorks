import { ConfigError, datasetEngineUrl } from "@/lib/config"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// DatasetEngine(services/dataset-orchestration) 중계. 브라우저는 이 길만 부르고, 여기서 DATASET_ENGINE_URL 의 /api/v1 로 넘긴다.
// 그래서 DatasetEngine 주소는 빌드에 박히지 않고, 바꾸면 front 재시작만 하면 된다.
// 업로드(최대 수 GB)도 이 길이라 본문은 읽지 않고 그대로 흘린다.

// 경로 조각은 영문 · 숫자 · - _ . 만. 상위 경로(..)는 막는다.
const SEGMENT = /^[A-Za-z0-9_.-]+$/

const FORWARD_REQUEST_HEADERS = ["content-type", "content-length", "accept", "last-event-id"]
const RESPONSE_HEADERS = ["content-type", "content-disposition", "content-length", "retry-after", "x-request-id"]

function errorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

async function relay(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params
  if (path.length === 0 || path.some((s) => !SEGMENT.test(s) || s === "." || s === "..")) {
    return errorResponse(404, "dataset_engine.not_found", "없는 경로이다", false)
  }
  const joined = path.join("/")
  return withRequestId(request, `/api/dataset-engine/${joined}`, async (requestId) => {
    let base: string
    try {
      base = datasetEngineUrl()
    } catch (e) {
      if (e instanceof ConfigError) {
        return errorResponse(503, "dataset_engine.not_configured", "DatasetEngine 주소(DATASET_ENGINE_URL)가 설정되지 않았습니다", false)
      }
      throw e
    }
    const headers = new Headers()
    headers.set(REQUEST_ID_HEADER, requestId)
    for (const name of FORWARD_REQUEST_HEADERS) {
      const v = request.headers.get(name)
      if (v) headers.set(name, v)
    }
    const hasBody = request.method !== "GET" && request.method !== "HEAD"
    try {
      const upstream = await fetch(`${base}/api/v1/${joined}${new URL(request.url).search}`, {
        method: request.method,
        headers,
        body: hasBody ? request.body : undefined,
        ...(hasBody ? { duplex: "half" } : {}),
        signal: request.signal,
        cache: "no-store",
      } as RequestInit & { duplex?: "half" })
      const out = new Headers({ "Cache-Control": "no-store" })
      for (const name of RESPONSE_HEADERS) {
        const v = upstream.headers.get(name)
        if (v) out.set(name, v)
      }
      return new Response(upstream.body, { status: upstream.status, headers: out })
    } catch {
      return errorResponse(503, "dataset_engine.unreachable", "DatasetEngine 에 연결하지 못했습니다", true)
    }
  })
}

export const GET = relay
export const POST = relay
export const PUT = relay
export const PATCH = relay
export const DELETE = relay
