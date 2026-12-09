import { registryErrorResponse, relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 삭제 미리보기(0254) 중계. 읽기만.
export async function GET(request: Request, ctx: { params: Promise<{ versionId: string }> }): Promise<Response> {
  const { versionId } = await ctx.params
  if (!/^[1-9][0-9]{0,17}$/.test(versionId)) return registryErrorResponse(404, "registration.not_found", "없는 경로이다", false)
  return relayGetToRegistry(request, `/admin/pairs/${versionId}/delete-plan`, [])
}
