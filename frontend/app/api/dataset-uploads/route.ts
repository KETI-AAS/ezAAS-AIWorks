// 출처: develop 535096b frontend/app/api/dataset-uploads/route.ts
import { relayToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 넘길 머리글은 셋뿐이다(셋째는 「요약만 받기」 — 빠지면 고르기만 한 파일이 저장되므로 꼭 넘긴다). 본문(학습 데이터셋 파일)은 읽지 않고 그대로 서비스로 흘린다(메모리에 모으지 않는다).
// x-file-name 은 UTF-8 퍼센트 인코딩 그대로 간다 — 파일 이름은 등록 요청이 아니라 이 올리기 요청에만 싣는다.
const FORWARD_REQUEST_HEADERS = ["content-type", "x-file-name", "x-dataset-inspect-only"]

export function POST(request: Request): Promise<Response> {
  return relayToRegistry(request, "/dataset-uploads", FORWARD_REQUEST_HEADERS)
}
