import { deApiUrl, deDevActorUserId } from "@/lib/de/config"
import { readBodyLimited } from "@/lib/de/relay-body"
import { REQUEST_ID_HEADER, routePattern, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// query: 화면이 실제로 싣는 질의 이름(lib/de/client.ts). 그 밖의 이름은 버린다.
// download: 파일 내려받기 — 같은 출처로 내려주므로 attachment 로만 준다.
type Allowed = { method: string; pattern: RegExp; query?: readonly string[]; download?: true }

const ALLOWED: Allowed[] = [
  { method: "GET", pattern: /^healthz$/ },
  { method: "GET", pattern: /^model-versions\/\d+$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/events$/ },
  { method: "POST", pattern: /^model-versions\/\d+\/(wake|sleep|predict|predict-file)$/ },
  { method: "POST", pattern: /^model-versions\/\d+\/review\/(approve|reject)$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/input-contract$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/train-contract$/ },
  { method: "GET", pattern: /^model-versions\/\d+\/inference-results$/, query: ["limit", "before"] },
  { method: "GET", pattern: /^inference-results\/\d+$/ },
  { method: "GET", pattern: /^inference-results\/\d+\/file$/, download: true },
  { method: "GET", pattern: /^inference-jobs\/\d+$/ },
  { method: "GET", pattern: /^inference-jobs\/\d+\/result$/ },
  { method: "GET", pattern: /^inference-jobs\/\d+\/events$/, query: ["log", "log_after"] },
  { method: "GET", pattern: /^inference-jobs\/\d+\/logs$/, query: ["after", "limit"] },
  { method: "POST", pattern: /^inference-jobs$/ },
  { method: "POST", pattern: /^inference-jobs\/\d+\/cancel$/ },
  { method: "GET", pattern: /^prep-jobs\/\d+$/ },
  { method: "GET", pattern: /^prep-jobs\/\d+\/events$/ },
  { method: "POST", pattern: /^train-runs\/\d+\/cancel$/ },
  { method: "GET", pattern: /^train-algorithms$/ },
  { method: "POST", pattern: /^train-runs$/ },
  { method: "GET", pattern: /^train-runs\/\d+$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/events$/, query: ["log", "log_after"] },
  { method: "GET", pattern: /^train-runs\/\d+\/logs$/, query: ["after", "limit"] },
  { method: "GET", pattern: /^train-runs\/\d+\/report$/ },
  { method: "GET", pattern: /^train-runs\/\d+\/model-file$/, download: true },
  { method: "GET", pattern: /^train-runs\/\d+\/artifacts\/(bundle|aasx)$/, download: true },
  { method: "GET", pattern: /^ai-ready-datasets$/, query: ["limit", "before", "ai_model_version_id"] },
]

// 브라우저 값 중 이것만 넘긴다. X-Actor-User-Id 는 서버 설정값으로, X-Request-ID 는 검사한 값(lib/request-id.ts)으로만 붙인다.
const FORWARD_REQUEST_HEADERS = ["content-type", "last-event-id", "idempotency-key"]

// DE 응답 머리글 중 이것만 돌려준다. 앞 둘 밖은 학습 결과 · 모델 파일 내려받기가 쓴다.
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

  const allowed = ALLOWED.find((a) => a.method === method && a.pattern.test(joined))
  if (!allowed) {
    // 허용 밖 경로는 브라우저가 정한 글이라 로그에 싣지 않는다.
    return withRequestId(request, "/api/de/(not_allowed)", async () =>
      errorResponse(404, "relay.not_allowed", "중계가 허용하지 않는 경로다", false),
    )
  }
  return withRequestId(request, `/api/de/${routePattern(joined)}`, (requestId) =>
    forward(request, joined, allowed, requestId),
  )
}

// 허용한 이름만, 이름마다 첫 값 하나만 다시 만든다(lib/registry/relay.ts 와 같은 꼴).
function allowedQuery(request: Request, names: readonly string[] = []): string {
  const incoming = new URL(request.url).searchParams
  const query = new URLSearchParams()
  for (const name of names) {
    const v = incoming.get(name)
    if (v !== null) query.set(name, v)
  }
  const qs = query.toString()
  return qs ? `?${qs}` : ""
}

async function forward(request: Request, joined: string, allowed: Allowed, requestId: string): Promise<Response> {
  const method = allowed.method
  const headers = new Headers()
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  headers.set(REQUEST_ID_HEADER, requestId)
  // 압축을 풀었다 다시 모으지 않도록 평문으로 받는다.
  headers.set("accept-encoding", "identity")
  const actor = deDevActorUserId()
  if (actor) headers.set("x-actor-user-id", actor)

  try {
    // 본문은 DE 로 넘기기 전에 상한을 본다. 통째로 메모리에 올리기 전에 막는다.
    let body: Uint8Array<ArrayBuffer> | undefined
    if (method !== "GET") {
      const read = await readBodyLimited(request)
      if (!read.ok) return errorResponse(413, "request.too_large", "입력이 너무 크다(25 MB 초과). 나눠서 보낸다.", false)
      body = read.body
    }
    const upstream = await fetch(`${deApiUrl()}/${joined}${allowedQuery(request, allowed.query)}`, {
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
    // 같은 출처로 내려주는 응답이 브라우저에서 다른 종류(HTML 등)로 풀리지 않게 한다.
    out.set("X-Content-Type-Options", "nosniff")
    if (allowed.download && upstream.ok && !/^attachment\b/i.test(out.get("content-disposition") ?? "")) {
      out.set("Content-Disposition", "attachment")
    }
    if (upstream.headers.get("content-type")?.includes("text/event-stream")) {
      out.set("Cache-Control", "no-cache, no-transform")
      out.set("X-Accel-Buffering", "no")
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return errorResponse(503, "relay.de_unreachable", "AI 엔진에 닿지 못했다", true, {
      "Retry-After": "5",
    })
  }
}

export { relay as GET, relay as POST }
