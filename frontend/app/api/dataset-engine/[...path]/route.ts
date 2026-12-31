// 출처: develop 535096b frontend/app/api/dataset-engine/[...path]/route.ts · 바꿈: 허용 목록(학습 2 · 3단계가 부르는 길의 GET · POST 만) 추가 · PUT · PATCH · DELETE 길 뺌
import { ConfigError, datasetEngineUrl } from "@/lib/config"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// DatasetEngine(services/dataset-engine) 중계. 브라우저는 이 길만 부르고, 여기서 DATASET_ENGINE_URL 의 /api/v1 로 넘긴다.
// 그래서 DatasetEngine 주소는 빌드에 박히지 않고, 바꾸면 front 재시작만 하면 된다.
// 업로드(최대 수 GB)도 이 길이라 본문은 읽지 않고 그대로 흘린다.
// DatasetEngine 은 남의 팀 서비스라 행위자 · 서버 사이 비밀 머리글을 보내지 않는다(누구로 기록할지는 엔진이 자기 설정으로 정한다).

const ID = "[A-Za-z0-9_-]{1,80}"

// 학습 화면이 부르는 길만. 이 밖은 막는다.
const ALLOWED: { method: string; pattern: RegExp }[] = [
  { method: "POST", pattern: /^ingestion\/uploads$/ },
  { method: "POST", pattern: /^ingestion\/sources$/ },
  { method: "POST", pattern: new RegExp(`^ingestion/sources/${ID}/(test|discover)$`) },
  { method: "POST", pattern: new RegExp(`^ingestion/sources/${ID}/groups/${ID}/register$`) },
  { method: "POST", pattern: /^mapping\/requirements\/parse$/ },
  { method: "POST", pattern: /^mapping\/builds$/ },
  { method: "GET", pattern: new RegExp(`^mapping/builds/${ID}/review$`) },
  { method: "POST", pattern: new RegExp(`^mapping/builds/${ID}/(decisions|confirm|generate)$`) },
  { method: "GET", pattern: new RegExp(`^mapping/datasets/${ID}$`) },
  // 동료 학습 화면(components/dataset-engine/training-data)이 더 부르는 길 일곱(12-28 합침)
  { method: "GET", pattern: new RegExp(`^ingestion/sources/${ID}/groups/${ID}/(annotation|preview)$`) },
  { method: "GET", pattern: new RegExp(`^mapping/builds/${ID}/feasibility$`) },
  { method: "GET", pattern: /^mapping\/specs\/suggest$/ },
  { method: "POST", pattern: new RegExp(`^mapping/specs/${ID}/reuse$`) },
  { method: "GET", pattern: new RegExp(`^mapping/datasets/${ID}/download$`) },
  { method: "GET", pattern: new RegExp(`^catalog/datasets/${ID}/aas$`) },
]

const FORWARD_REQUEST_HEADERS = ["content-type", "content-length", "accept"]
const RESPONSE_HEADERS = ["content-type", "content-disposition", "content-length", "retry-after", "x-request-id"]

function errorResponse(status: number, code: string, message: string, retryable: boolean): Response {
  return Response.json(
    { error: { code, message, retryable } },
    { status, headers: { "Cache-Control": "no-store", ...(retryable ? { "Retry-After": "5" } : {}) } },
  )
}

async function relay(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params
  const joined = path.join("/")
  const method = request.method.toUpperCase()
  if (!ALLOWED.some((a) => a.method === method && a.pattern.test(joined))) {
    return errorResponse(404, "dataset_engine.not_found", "없는 경로이다", false)
  }
  return withRequestId(request, `/api/dataset-engine/${path[0]}/(…)`, async (requestId) => {
    let base: string
    try {
      base = datasetEngineUrl()
    } catch (e) {
      if (e instanceof ConfigError) {
        return errorResponse(503, "dataset_engine.not_configured", "데이터 엔진 주소가 설정되지 않았어요. 관리자에게 알려 주세요.", false)
      }
      throw e
    }
    const headers = new Headers()
    headers.set(REQUEST_ID_HEADER, requestId)
    for (const name of FORWARD_REQUEST_HEADERS) {
      const v = request.headers.get(name)
      if (v) headers.set(name, v)
    }
    const hasBody = method !== "GET"
    try {
      const upstream = await fetch(`${base}/api/v1/${joined}${new URL(request.url).search}`, {
        method,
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
    } catch (e) {
      // 기다리는 시간(약 5분)을 넘겨 끊긴 것. 시킨 일은 서비스에서 계속 돌 수 있으니 바로 다시 하라고 하지 않는다.
      if ((e as { cause?: { code?: unknown } }).cause?.code === "UND_ERR_HEADERS_TIMEOUT") {
        return errorResponse(503, "dataset_engine.timeout", "5분 넘게 답이 없어 화면 연결이 끊겼어요. 시작한 작업은 뒤에서 계속되고 있을 수 있어요. 이 화면에서는 결과를 이어 볼 수 없어요.", false)
      }
      return errorResponse(503, "dataset_engine.unreachable", "데이터 엔진에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.", true)
    }
  })
}

export const GET = relay
export const POST = relay
