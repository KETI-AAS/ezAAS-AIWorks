// 우리 코드(쓰기 6): 등록한 모델 판의 AASX 첨부 목록. 서비스에서 판의 AASX 꾸러미를 받아 이 서버에서 풀어 첨부 폴더(aasx/files/) 아래를 나열한다.
// 읽기만. 응답: { state: "ok", refs, items[] } | { state: "no_package", items: [] }. items 는 첨부 {path,size,contentType,sha256,referencedBy} 와
// 꾸러미에 없는 가리킴 {path,missing:true,referencedBy}. 못 읽으면 오류 응답이다(「0개」 로 속이지 않는다).
import { listAttachments } from "@/lib/registry/aasx-package"
import { openVersionPackage } from "@/lib/registry/attachments"
import { registryErrorResponse } from "@/lib/registry/relay"
import { withRequestId } from "@/lib/request-id"
import { attachmentFailure, VERSION_ID } from "@/lib/registry/attachment-failure"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request, context: { params: Promise<{ versionId: string }> }): Promise<Response> {
  const { versionId } = await context.params
  if (!VERSION_ID.test(versionId)) return registryErrorResponse(400, "attachments.bad_request", "모델 판 번호는 양의 정수여야 합니다", false)
  return withRequestId(request, "/api/model-versions/:id/attachments", async (requestId) => {
    const got = await openVersionPackage(Number(versionId), requestId, request.signal)
    if (got.kind === "no_package") return Response.json({ state: "no_package", items: [] }, { headers: { "Cache-Control": "no-store" } })
    if (got.kind !== "ok") return attachmentFailure(got.kind)
    try {
      const items = await listAttachments(got.pack, got.environment)
      return Response.json({ state: "ok", refs: got.environment === null ? "unknown" : "known", items }, { headers: { "Cache-Control": "no-store" } })
    } catch {
      return attachmentFailure("bad_package")
    }
  })
}
