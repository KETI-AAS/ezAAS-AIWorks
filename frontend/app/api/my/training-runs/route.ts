import { deployEngineUrl } from "@/lib/config"
import { loadMyTraining, type EngineRead } from "@/lib/jobs/my-training"
import { setServerActor } from "@/lib/registry/actor-header"
import { versionNames } from "@/lib/registry/later-version"
import { listRegistrations } from "@/lib/registry/registrations"
import { REQUEST_ID_HEADER, withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** 부름 하나의 시간 상한. */
const TIMEOUT_MS = 5000

// 마이페이지의 내 학습 이력. kind 와 user_id 는 서버가 정한다(lib/jobs/my-training.ts).
export function GET(request: Request): Promise<Response> {
  return withRequestId(request, "/api/my/training-runs", (requestId) => readMine(request, requestId))
}

async function readMine(request: Request, requestId: string): Promise<Response> {
  const headers = new Headers({ "accept-encoding": "identity", [REQUEST_ID_HEADER]: requestId })
  const actor = setServerActor(headers, "engine")
  const read: EngineRead = async (path) => {
    try {
      const res = await fetch(`${deployEngineUrl()}${path}`, {
        headers,
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
      return { status: res.status, body: await res.json().catch(() => null) }
    } catch {
      return null
    }
  }
  const result = await loadMyTraining({ actor, search: new URL(request.url).search, read, modelNames })
  const out = { "Cache-Control": "no-store" }
  if (result.ok) return Response.json(result.page, { headers: out })
  const { status, code, message, retryable } = result
  return Response.json({ error: { code, message, retryable } }, { status, headers: retryable && status === 503 ? { ...out, "Retry-After": "5" } : out })
}

// 이름을 못 읽거나 늦으면 「버전 N」 으로 보이면 된다 — 목록을 붙잡지 않는다.
async function modelNames(): Promise<Record<number, string>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), TIMEOUT_MS)
  })
  try {
    const regs = await Promise.race([listRegistrations(200), late])
    return regs?.kind === "ok" ? versionNames(regs.items) : {}
  } finally {
    clearTimeout(timer)
  }
}
