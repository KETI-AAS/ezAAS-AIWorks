// 출처: develop 535096b frontend/app/api/catalog/[...path]/route.ts · 바꿈: 모델 상세(models/번호)만 허용 — 학습 3단계가 모델 AAS 를 읽는 길이다
import { registryErrorResponse, relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 읽기 길(등록 서비스 GET /catalog/models/번호) 중계. 읽기만 — 쓰기 방법은 없다.
const ALLOWED = /^models\/[1-9][0-9]{0,17}$/

export async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params
  const joined = path.join("/")
  if (!ALLOWED.test(joined)) {
    if (path.length === 2 && ["models", "datasets", "pairs"].includes(path[0])) {
      return registryErrorResponse(400, "registration.bad_request", "자산 번호는 양의 정수여야 합니다.", false)
    }
    return registryErrorResponse(404, "registration.not_found", "없는 경로이다", false)
  }
  return relayGetToRegistry(request, `/catalog/${joined}`, [])
}
