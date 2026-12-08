import { getCatalogModel } from "@/lib/registry/catalog"
import { readAasHyperparameters, type AasHyperparameters } from "@/lib/training/aas-hyperparameters"
import { withRequestId } from "@/lib/request-id"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 학습 6단계의 처음 값: 그 모델 버전 AAS 의 학습 설정 한 줄만 읽어 준다(AAS 전체를 브라우저로 보내지 않는다). 읽기만.
// 등록 서비스에 닿지 못하거나 없는 번호여도 200 으로 까닭을 준다 — 화면은 그 까닭을 보이고 엔진 기본값으로 채운다.
const REASONS = {
  not_found: "등록 서비스에 이 모델 버전이 없어 엔진 기본값으로 채웠습니다.",
  unreachable: "등록 서비스에 닿지 못해 엔진 기본값으로 채웠습니다.",
  error: "등록 서비스 응답을 읽지 못해 엔진 기본값으로 채웠습니다.",
} as const

export function GET(request: Request, ctx: { params: Promise<{ versionId: string }> }): Promise<Response> {
  return withRequestId(request, "/api/aas-hyperparameters/:id", async () => {
    const { versionId } = await ctx.params
    if (!/^[1-9][0-9]{0,17}$/.test(versionId)) {
      return Response.json(
        { error: { code: "request.invalid", message: "모델 버전 번호가 올바르지 않다", retryable: false } },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      )
    }
    const r = await getCatalogModel(Number(versionId))
    const body: AasHyperparameters =
      r.kind === "ok" ? readAasHyperparameters(r.data.environment, r.data.environment_omitted) : { kind: "none", reason: REASONS[r.kind] }
    return Response.json({ ai_model_version_id: Number(versionId), ...body }, { headers: { "Cache-Control": "no-store" } })
  })
}
