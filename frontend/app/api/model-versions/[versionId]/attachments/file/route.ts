// 우리 코드(쓰기 6): 첨부 한 개 내려받기. ?path= 는 꾸러미의 첨부 폴더(aasx/files/) 아래 파일 하나여야 한다 — 폴더 밖 · .. · 낯선 글자는 서비스를 부르기 전에 거절한다.
// 항상 내려받기 머리글(attachment)로 보내고 브라우저가 형식을 짐작하지 못하게(nosniff) 한다. 화면의 「보기」 도 이 길을 fetch 로 읽어 글자 · 그림으로만 그린다.
import { isAttachmentPath } from "@/lib/aas/attachment-paths"
import { downloadDisposition } from "@/lib/aas/attachment-view"
import { readAttachment } from "@/lib/registry/aasx-package"
import { openVersionPackage } from "@/lib/registry/attachments"
import { registryErrorResponse } from "@/lib/registry/relay"
import { withRequestId } from "@/lib/request-id"
import { attachmentFailure, VERSION_ID } from "@/lib/registry/attachment-failure"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(request: Request, context: { params: Promise<{ versionId: string }> }): Promise<Response> {
  const { versionId } = await context.params
  if (!VERSION_ID.test(versionId)) return registryErrorResponse(400, "attachments.bad_request", "모델 판 번호는 양의 정수여야 합니다", false)
  const path = new URL(request.url).searchParams.get("path")
  if (!isAttachmentPath(path)) return registryErrorResponse(400, "attachments.bad_path", "첨부 파일 경로가 올바르지 않습니다", false)
  return withRequestId(request, "/api/model-versions/:id/attachments/file", async (requestId) => {
    const got = await openVersionPackage(Number(versionId), requestId, request.signal)
    if (got.kind === "no_package") return registryErrorResponse(404, "attachments.file_not_found", "이 판에는 그 첨부 파일이 없어요", false)
    if (got.kind !== "ok") return attachmentFailure(got.kind)
    let found: Awaited<ReturnType<typeof readAttachment>>
    try {
      found = await readAttachment(got.pack, path)
    } catch {
      return attachmentFailure("bad_package")
    }
    if (!found) return registryErrorResponse(404, "attachments.file_not_found", "이 판에는 그 첨부 파일이 없어요", false)
    return new Response(new Uint8Array(found.bytes), {
      status: 200,
      headers: {
        "Content-Type": found.contentType,
        "Content-Length": String(found.bytes.length),
        "Content-Disposition": downloadDisposition(path),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    })
  })
}
