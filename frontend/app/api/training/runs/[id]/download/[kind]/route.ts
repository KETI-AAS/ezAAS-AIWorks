// 학습 모델 내려받기 길. 브라우저는 이 길만 부르고, 엔진(GET /train-runs/{번호}/artifacts/{종류})은 화면 서버가 서버가 정한 행위자로 부른다.
// 번호는 양의 정수, 종류는 bundle · aasx 만. 응답은 흘려 보내고(통째로 메모리에 올리지 않는다), 내려받는 이름은 우리말(RFC 5987) + 아스키 대체 이름.
import { deployEngineUrl } from "@/lib/config"
import { setServerActor } from "@/lib/registry/actor-header"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"
import { contentDisposition, DOWNLOAD_FAILED, MISSING_FILE, parseDownload, type DownloadKind } from "@/lib/training/download"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const SAFE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

// 엔진이 종류를 알려 주지 못할 때의 종류별 기본값.
const DEFAULT_TYPE: Record<DownloadKind, string> = { bundle: "application/zip", aasx: "application/octet-stream" }

function problem(status: number, code: string, message: string, retryable: boolean, extra: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message, retryable } }, { status, headers: { ...SAFE_HEADERS, ...extra } })
}

type Ctx = { params: Promise<{ id: string; kind: string }> }

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const { id, kind } = await ctx.params
  const asked = parseDownload(id, kind)
  if (!asked) return problem(404, "download.not_allowed", "받을 수 없는 파일이에요", false)
  return withRequestId(request, `/api/training/runs/:id/download/${asked.kind}`, (requestId) => send(request, asked.id, asked.kind, requestId))
}

async function send(request: Request, id: number, kind: DownloadKind, requestId: string): Promise<Response> {
  const headers = new Headers()
  headers.set(REQUEST_ID_HEADER, requestId)
  // 압축을 풀었다 다시 모으지 않도록 평문으로 받는다.
  headers.set("accept-encoding", "identity")
  setServerActor(headers, "engine")
  try {
    const upstream = await fetch(`${deployEngineUrl()}/train-runs/${id}/artifacts/${kind}`, { method: "GET", headers, signal: request.signal, cache: "no-store" })
    if (upstream.status === 404) {
      await upstream.body?.cancel()
      return problem(404, "download.file_missing", MISSING_FILE, false)
    }
    if (!upstream.ok) {
      await upstream.body?.cancel()
      const wait = upstream.headers.get("retry-after")
      return problem(upstream.status, "download.failed", DOWNLOAD_FAILED, upstream.status >= 500, wait ? { "Retry-After": wait } : {})
    }
    const out = new Headers(SAFE_HEADERS)
    out.set("Content-Type", upstream.headers.get("content-type") ?? DEFAULT_TYPE[kind])
    out.set("Content-Disposition", contentDisposition(id, kind))
    for (const name of ["content-length", "x-content-sha256"]) {
      const v = upstream.headers.get(name)
      if (v) out.set(name, v)
    }
    return new Response(upstream.body, { status: 200, headers: out })
  } catch {
    return problem(503, "download.engine_unreachable", "AI 엔진에 연결하지 못했어요", true, { "Retry-After": "5" })
  }
}
