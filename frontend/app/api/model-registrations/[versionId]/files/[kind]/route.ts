import { registryErrorResponse, relayDownload } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 등록한 판의 모델 파일 · 데이터셋 파일 · 주석 파일(0258) 내려받기(0221). 판 번호는 양의 정수, kind 는 model | dataset | annotation 만 받는다.
const KINDS = new Set(["model", "dataset", "annotation"])

export function GET(request: Request, ctx: { params: Promise<{ versionId: string; kind: string }> }): Promise<Response> {
  return call(request, ctx)
}

async function call(request: Request, { params }: { params: Promise<{ versionId: string; kind: string }> }): Promise<Response> {
  const { versionId, kind } = await params
  if (!/^[1-9][0-9]*$/.test(versionId) || !KINDS.has(kind)) {
    return registryErrorResponse(400, "registration.bad_request", "모델 판 번호나 파일 종류가 올바르지 않습니다", false)
  }
  return relayDownload(request, `/model-registrations/${versionId}/files/${kind}`)
}
