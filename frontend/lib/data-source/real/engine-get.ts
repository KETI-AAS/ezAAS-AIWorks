// 서버 전용. 실제 어댑터가 RegistryEngine · DeployEngine 을 읽는 GET 하나. 닿지 못하면 null — 지어내지 않는다.
// 주소가 비어도(ConfigError) null 로 답한다. 이때 fetch 는 부르지 않는다.
import { deployEngineUrl, registryEngineUrl } from "@/lib/config"
import { serverActorRecord } from "@/lib/registry/actor-header"

export type EngineTarget = "registry" | "engine"
export type EngineReply = { status: number; body: unknown }

const TIMEOUT_MS = 5000

export async function engineGet(target: EngineTarget, path: string): Promise<EngineReply | null> {
  try {
    const base = target === "registry" ? registryEngineUrl() : deployEngineUrl()
    const res = await fetch(`${base}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: serverActorRecord(target),
    })
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // 본문이 JSON 이 아니면 상태만으로 다룬다.
    }
    return { status: res.status, body }
  } catch {
    return null
  }
}
