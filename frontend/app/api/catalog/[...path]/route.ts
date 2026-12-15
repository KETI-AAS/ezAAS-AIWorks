import { registryErrorResponse, relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 목록 · 상세 읽기 길(등록 서비스 GET /catalog/...) 중계. 읽기만 — 모델 · 데이터셋 · 짝의 목록과 번호 하나뿐이고 쓰기 방법은 없다.
const ALLOWED = /^(models|datasets|pairs)(\/[1-9][0-9]{0,17})?$/

export async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params
  const joined = path.join("/")
  if (!ALLOWED.test(joined)) {
    return registryErrorResponse(404, "registration.not_found", "없는 경로이다", false)
  }
  return relayGetToRegistry(request, `/catalog/${joined}`, ["limit"])
}
