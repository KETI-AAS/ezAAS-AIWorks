// 학습 한 번의 행 수(학습 · 검증 · 평가). 브라우저는 이 길만 부르고, 모델 묶음의 meta.json 은 화면 서버만 읽는다.
// 번호는 양의 정수. 읽지 못하면 200 에 rowCounts: null — 화면이 「아직 없음」 이라고 적는다.
import { readRowCounts } from "@/lib/training/bundle-meta"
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
  if (!asked) return Response.json({ error: { code: "row_counts.not_allowed", message: "읽을 수 없는 번호예요", retryable: false } }, { status: 404, headers: SAFE_HEADERS })
  return withRequestId(request, "/api/training/runs/:id/row-counts", async () => Response.json({ rowCounts: await readRowCounts(asked.id) }, { headers: SAFE_HEADERS }))
}
