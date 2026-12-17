// 우리 코드(develop 에 없는 길): 등록 뒤 데이터셋 카드(개요 · 키워드 · 공개 범위)를 서비스로 흘린다. model-registrations 중계와 같은 꼴.
// 서비스 POST /model-registrations/{v}/dataset-card — 본문 {summary?, keywords?, visibility?} · 16 KB 상한 · 등록한 사람만.
import { registryErrorResponse, relayToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 본문은 JSON 한 가지뿐이라 content-type 만 넘긴다. 판 번호가 양의 정수 글이 아니면 서비스로 보내지 않는다(경로에 낯선 글자가 붙지 않게).
const FORWARD_REQUEST_HEADERS = ["content-type"]
const VERSION_ID = /^[1-9]\d{0,14}$/

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }): Promise<Response> {
  const { versionId } = await context.params
  if (!VERSION_ID.test(versionId)) return registryErrorResponse(400, "registration.bad_request", "모델 판 번호는 양의 정수여야 합니다", false)
  return relayToRegistry(request, `/model-registrations/${versionId}/dataset-card`, FORWARD_REQUEST_HEADERS)
}
