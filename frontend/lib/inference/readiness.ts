// 서버 전용. 「추론 가능」의 기준은 여기 한 곳이다.
// 모델 상세 화면과 /api/inference-readiness 가 같이 쓴다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/readiness.ts 는 서버에서만 불러올 수 있다")
}

import { bindingFor } from "@/lib/de/bindings"
import { registeredVersionOf } from "@/lib/registry/deploy-target"
import { getRegistration } from "@/lib/registry/registrations"
import { loadContract } from "./contract-source"
import { loadDevSeedContract } from "./dev-seed-contract"
import type { InferenceEntry } from "./readiness-reason"

// 기준 답 없이 준비한 판이면 ready 에 그 코드를 싣는다 — 상세 배지가 「답 대조 안 함」 을 보인다(0299).
const readyOf = (answerCheck: string | undefined): InferenceEntry => (answerCheck ? { state: "ready", answerCheck } : { state: "ready" })

// 계약을 읽을 수 있고 DE 연결이 있을 때만 ready.
// requestId 는 엔진으로 가는 부름에 X-Request-ID 로 붙는다(없으면 안 붙인다).
export async function inferenceEntryFor(modelId: string, requestId?: string): Promise<InferenceEntry> {
  const registered = registeredVersionOf(modelId)
  if (registered !== null) return registeredEntryFor(registered, requestId)
  const binding = bindingFor(modelId)
  const contract = binding ? await loadContract(binding.versionId, requestId) : await loadDevSeedContract(modelId)
  if (!contract.ok) return { state: "no_contract", missing: contract.problems.length, source: contract.source, detail: contract.problems[0]?.message ?? "" }
  if (!binding) return { state: "no_binding" }
  return readyOf(contract.contract.answerCheck)
}

// 올린 판(`reg-<판 번호>`)은 연결 값을 DEPLOY_ENGINE_BINDINGS 가 아니라 등록 서비스 행에서 만든다(추론 화면과 같은 규칙).
// 등록 행이 없거나(짝 · AAS 가 없는 모델) 등록 서비스에 닿지 못하면 연결 안 됨으로 다룬다.
async function registeredEntryFor(versionId: number, requestId?: string): Promise<InferenceEntry> {
  const r = await getRegistration(versionId)
  if (r.kind !== "ok") return { state: "no_binding" }
  const contract = await loadContract(r.item.ai_model_version_id, requestId)
  if (!contract.ok) return { state: "no_contract", missing: contract.problems.length, source: contract.source, detail: contract.problems[0]?.message ?? "" }
  return readyOf(contract.contract.answerCheck)
}
