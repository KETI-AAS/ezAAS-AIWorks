// 등록 ① 데이터셋이 읽는 길: 이미 등록된 데이터셋의 주소 · 이름 · 판 수. 등록 서비스 GET /catalog/datasets 읽기 중계(limit 만 넘긴다). 쓰기 방법은 없다.
import { relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export function GET(request: Request): Promise<Response> {
  return relayGetToRegistry(request, "/catalog/datasets", ["limit"])
}
