import { deployEngineUrl } from "@/lib/config"
import { jobsQueryFor } from "@/lib/jobs/actor-filter"
import { setServerActor } from "@/lib/registry/actor-header"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 알려진 빈틈: 이 제품에는 아직 로그인이 없어 이 경로에 접근 검사가 없다.
// 주소를 아는 누구나 모든 사용자의 작업을 읽을 수 있다(user_id 를 강제하지 않는다).
// 로그인이 생기면 관리자만 부르도록 여기서 먼저 막아야 한다. 사용자 거름이 들어갈 자리는 jobsQueryFor 한 곳(lib/jobs/actor-filter.ts) — 지금은 거르지 않는다.
export function GET(request: Request): Promise<Response> {
  return withRequestId(request, "/api/admin/jobs", (requestId) => readJobs(request, requestId))
}

async function readJobs(request: Request, requestId: string): Promise<Response> {
  const headers = new Headers({ "accept-encoding": "identity", [REQUEST_ID_HEADER]: requestId })
  const actor = setServerActor(headers, "engine")
  try {
    const upstream = await fetch(`${deployEngineUrl()}/jobs${jobsQueryFor(new URL(request.url).search, actor || null)}`, {
      headers,
      signal: request.signal,
      cache: "no-store",
    })
    const out = new Headers({ "Cache-Control": "no-store" })
    const type = upstream.headers.get("content-type")
    if (type) out.set("content-type", type)
    return new Response(upstream.body, { status: upstream.status, headers: out })
  } catch {
    return Response.json(
      { error: { code: "relay.deploy_engine_unreachable", message: "AI 엔진에 연결하지 못했습니다", retryable: true } },
      { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } },
    )
  }
}
