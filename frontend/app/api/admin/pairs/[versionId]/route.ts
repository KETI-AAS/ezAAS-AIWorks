import { registryErrorResponse, relayDeleteToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 관리자 AI 페어 삭제(0254) 중계. 관리자인지는 등록 서비스가 행위자의 역할로 판정한다(아니면 403).
// 알려진 빈틈: 로그인이 없어 행위자는 서버 설정값 하나다(app/api/admin/jobs 와 같다).
export async function DELETE(request: Request, ctx: { params: Promise<{ versionId: string }> }): Promise<Response> {
  const { versionId } = await ctx.params
  if (!/^[1-9][0-9]{0,17}$/.test(versionId)) return registryErrorResponse(404, "registration.not_found", "없는 경로이다", false)
  return relayDeleteToRegistry(request, `/admin/pairs/${versionId}`, ["fingerprint"])
}
