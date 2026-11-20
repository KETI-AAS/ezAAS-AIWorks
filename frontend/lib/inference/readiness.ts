// 서버 전용. 「추론 가능」의 기준은 여기 한 곳이다.
// 모델 상세 화면과 /api/inference-readiness 가 같이 쓴다.
if (typeof window !== "undefined") {
  throw new Error("lib/inference/readiness.ts 는 서버에서만 불러올 수 있다")
}

import { bindingFor } from "@/lib/de/bindings"
import { loadContract } from "./contract-source"
import { loadDevSeedContract } from "./dev-seed-contract"
import type { InferenceEntry } from "./readiness-reason"

// 계약을 읽을 수 있고 DE 연결이 있을 때만 ready.
// requestId 는 엔진으로 가는 부름에 X-Request-ID 로 붙는다(없으면 안 붙인다).
export async function inferenceEntryFor(modelId: string, requestId?: string): Promise<InferenceEntry> {
  const binding = bindingFor(modelId)
  const contract = binding ? await loadContract(binding.versionId, requestId) : await loadDevSeedContract(modelId)
  if (!contract.ok) return { state: "no_contract", missing: contract.problems.length, source: contract.source, detail: contract.problems[0]?.message ?? "" }
  if (!binding) return { state: "no_binding" }
  return { state: "ready" }
}
