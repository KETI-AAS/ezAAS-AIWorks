import { relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 허브 인스턴스 목록(등록 서비스가 Hub 동기화 표를 읽기만 한다). 찾기 · 지워진 것 · 쪽 값만 넘긴다.
export function GET(request: Request): Promise<Response> {
  return relayGetToRegistry(request, "/hub-instances", ["q", "include_deleted", "limit", "offset"])
}
