// 서버 전용. AI 엔진이 이 판을 실제로 실행하는 환경(GET /model-versions/{판} 의 runtime 칸, 0343)을 읽는다.
// 못 읽으면(연결 실패 · 404 · 옛 엔진에 칸이 없음 · 꼴이 다름) null — 화면은 AAS 글 그대로 보인다. 오류를 내지 않는다.
if (typeof window !== "undefined") {
  throw new Error("lib/registry/engine-runtime.ts 는 서버에서만 불러올 수 있다")
}

import type { EngineRuntime } from "@/lib/data-source/contract"
import { engineGet } from "@/lib/data-source/real/engine-get"
import { parseRuntime } from "./runtime-view"

/** 응답 한 번(상태 · 본문)에서 runtime 만 꺼낸다. 200 이 아니면 null. */
export function runtimeOfReply(reply: { status: number; body: unknown } | null): EngineRuntime | null {
  if (!reply || reply.status !== 200) return null
  const body = reply.body
  if (typeof body !== "object" || body === null) return null
  return parseRuntime((body as Record<string, unknown>).runtime)
}

export async function loadEngineRuntime(versionId: number): Promise<EngineRuntime | null> {
  return runtimeOfReply(await engineGet("engine", `/model-versions/${versionId}`))
}
