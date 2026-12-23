// 출처: develop 535096b frontend/app/api/deploy-engine/[...path]/route.ts
import { deployEngineUrl } from "@/lib/config"
import { readBodyLimited } from "@/lib/deploy-engine/relay-body"
import { setServerActor } from "@/lib/registry/actor-header"
import { REQUEST_ID_HEADER, routePattern, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const ALLOWED: { method: string; pattern: RegExp }[] = [
  { method: "GET", pattern: /^healthz$/ },
  { method: "GET", pattern: /^model-versions\/\d+$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/events$/ },
  { method: "POST", pattern: /^model-versions\/\d+\/(wake|sleep|predict|predict-file)$/ },
  { method: "POST", pattern: /^model-versions\/\d+\/review\/(approve|reject)$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/input-contract$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/train-contract$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/inference-results$/ },
  { method: "GET", pattern: /^inference-results\/\d+$/ },
  { method: "GET", pattern: /^inference-results\/\d+\/file$/ },
  { method: "GET", pattern: /^inference-jobs\/\d+$/ },
  { method: "GET", pattern: /^inference-jobs\/\d+\/(events|result|logs)$/ },
  { method: "POST", pattern: /^inference-jobs$/ },
  { method: "POST", pattern: /^inference-jobs\/\d+\/cancel$/ },
  { method: "GET", pattern: /^prep-jobs\/\d+$/ },
  { method: "GET", pattern: /^prep-jobs\/\d+\/events$/ },
  { method: "GET", pattern: /^prep-jobs\/\d+\/logs$/ },
  { method: "POST", pattern: /^train-runs\/\d+\/cancel$/ },
  { method: "GET", pattern: /^train-algorithms$/ },
  { method: "POST", pattern: /^train-runs$/ },
  { method: "GET", pattern: /^train-runs\/\d+$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/events$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/logs$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/report$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/model-file$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/artifacts\/(bundle|aasx)$/ },
  { method: "GET", pattern: /^ai-ready-datasets$/ },
]

// 브라우저 값 중 이것만 넘긴다. X-Actor-User-Id 는 서버 설정값으로, X-Request-ID 는 검사한 값(lib/request-id.ts)으로만 붙인다.
const FORWARD_REQUEST_HEADERS = ["content-type", "last-event-id", "idempotency-key"]

// DeployEngine 응답 머리글 중 이것만 돌려준다. 앞 둘 밖은 학습 결과 · 모델 파일 내려받기가 쓴다.
const RESPONSE_HEADERS = [
  "content-type",
  "retry-after",
  "content-disposition",
  "content-length",
  "x-content-sha256",
  "x-train-validation-verdict",
  "x-produced-model-version-id",
  "x-model-file-found-by",
  "cache-control",
  "x-request-id",
]

function errorResponse(
  status: number,
  code: string,
  message: string,
  retryable: boolean,
  extra: Record<string, string> = {},
): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...extra } },
  )
}


type Ctx = { params: Promise<{ path: string[] }> }

async function relay(request: Request, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params
  const joined = path.join("/")
  const method = request.method.toUpperCase()

  if (!ALLOWED.some((a) => a.method === method && a.pattern.test(joined))) {
    // 허용 밖 경로는 브라우저가 정한 글이라 로그에 싣지 않는다.
    return withRequestId(request, "/api/deploy-engine/(not_allowed)", async () =>
      errorResponse(404, "relay.not_allowed", "중계가 허용하지 않는 경로다", false),
    )
  }
  return withRequestId(request, `/api/deploy-engine/${routePattern(joined)}`, (requestId) =>
    forward(request, joined, method, requestId),
  )
}

async function forward(request: Request, joined: string, method: string, requestId: string): Promise<Response> {
  const headers = new Headers()
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  headers.set(REQUEST_ID_HEADER, requestId)
  // 압축을 풀었다 다시 모으지 않도록 평문으로 받는다.
  headers.set("accept-encoding", "identity")
  setServerActor(headers, "engine")

  try {
    // 본문은 DeployEngine 으로 넘기기 전에 상한을 본다. 통째로 메모리에 올리기 전에 막는다.
    let body: Uint8Array<ArrayBuffer> | undefined
    if (method !== "GET") {
      const read = await readBodyLimited(request)
      if (!read.ok) return errorResponse(413, "request.too_large", "입력이 너무 크다(25 MB 초과). 나눠서 보낸다.", false)
      body = read.body
    }
    const upstream = await fetch(`${deployEngineUrl()}/${joined}${new URL(request.url).search}`, {
      method,
      headers,
      body,
      signal: request.signal,
      cache: "no-store",
    })

    const out = new Headers()
    for (const name of RESPONSE_HEADERS) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    if (upstream.headers.get("content-type")?.includes("text/event-stream")) {
      out.set("Cache-Control", "no-cache, no-transform")
      out.set("X-Accel-Buffering", "no")
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return errorResponse(503, "relay.deploy_engine_unreachable", "AI 엔진에 연결하지 못했습니다", true, {
      "Retry-After": "5",
    })
  }
}

export { relay as GET, relay as POST }
