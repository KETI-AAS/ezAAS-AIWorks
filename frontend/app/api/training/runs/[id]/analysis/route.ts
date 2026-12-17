// 학습 한 번의 분석(변수 중요도 · 실제 대 예측 · 크게 틀린 줄 · 곡선 · MAPE). 브라우저는 이 길만 부르고, 엔진의 분석 파일은 화면 서버만 읽는다.
// 번호는 양의 정수. 파일이 없거나 읽지 못하면 200 에 analysis: null — 화면이 분석 칸을 그리지 않는다. 엔진의 글 · 코드는 실어 보내지 않는다.
import { readAnalysis } from "@/lib/training/analysis-file"
import { parseDownload } from "@/lib/training/download"
import { withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const SAFE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

type Ctx = { params: Promise<{ id: string }> }

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const { id } = await ctx.params
  // 번호 규칙은 내려받기 길과 같다(양의 정수 글 · 열 자리까지).
  const asked = parseDownload(id, "bundle")
  if (!asked) return Response.json({ error: { code: "analysis.not_allowed", message: "읽을 수 없는 번호예요", retryable: false } }, { status: 404, headers: SAFE_HEADERS })
  return withRequestId(request, "/api/training/runs/:id/analysis", async () => Response.json({ analysis: await readAnalysis(asked.id) }, { headers: SAFE_HEADERS }))
}
