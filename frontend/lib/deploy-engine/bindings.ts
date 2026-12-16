// 서버 전용. 화면 모델 id → DeployEngine 모델 버전 · 묶음 번호. 값은 DEPLOY_ENGINE_BINDINGS(JSON, lib/config.ts)에서 읽는다.
import { deployEngineBindingsJson } from "@/lib/config"
import { log } from "@/lib/log"
if (typeof window !== "undefined") {
  throw new Error("lib/deploy-engine/bindings.ts 는 서버에서만 불러올 수 있다")
}

const logError = (msg: string) => log.error({ logger: "screen.de.bindings", msg })

export type Binding = { versionId: number; compositionId: number }

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0

// 요청마다 읽는다. 빌드 때 굳으면 환경 값을 바꿔도 화면이 따라오지 않는다.
export function readBindings(): Record<string, Binding> {
  const raw = deployEngineBindingsJson()
  if (!raw) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    logError("DEPLOY_ENGINE_BINDINGS 가 올바른 JSON 이 아니다. 모든 모델을 연결 안 됨으로 다룬다.")
    return {}
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    logError("DEPLOY_ENGINE_BINDINGS 는 {모델 id: {versionId, compositionId}} 모양이어야 한다.")
    return {}
  }
  const out: Record<string, Binding> = {}
  for (const [modelId, v] of Object.entries(parsed)) {
    const b = v as { versionId?: unknown; compositionId?: unknown } | null
    if (b && isId(b.versionId) && isId(b.compositionId)) {
      out[modelId] = { versionId: b.versionId, compositionId: b.compositionId }
    } else {
      logError(`DEPLOY_ENGINE_BINDINGS 의 ${modelId} 항목이 올바르지 않아 건너뛴다.`)
    }
  }
  return out
}

export function bindingFor(modelId: string): Binding | null {
  return readBindings()[modelId] ?? null
}
