import { registryErrorResponse, relayGetToRegistry } from "@/lib/registry/relay"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// 인스턴스 하나의 AAS 구조(environment). 키는 양의 정수만 받는다.
export async function GET(request: Request, ctx: { params: Promise<{ instanceKey: string }> }): Promise<Response> {
  const { instanceKey } = await ctx.params
  if (!/^[1-9][0-9]{0,17}$/.test(instanceKey)) {
    return registryErrorResponse(400, "registration.bad_request", "AAS 키가 올바르지 않습니다", false)
  }
  return relayGetToRegistry(request, `/hub-instances/${instanceKey}/environment`, ["include_deleted"])
}
