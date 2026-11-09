import { relayToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const FORWARD_REQUEST_HEADERS = ["content-type", "x-file-name"]

// 본문(AASX)은 읽지 않고 그대로 서비스로 흘린다.
export function POST(request: Request): Promise<Response> {
  return relayToRegistry(request, "/aasx-uploads", FORWARD_REQUEST_HEADERS)
}
