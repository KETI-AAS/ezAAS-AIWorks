// 서버 전용. 추론 화면 id → 화면에 보일 모델 이름과 엔진 판 연결(binding).
// `reg-<판 번호>` 는 등록 서비스에 올린 판이다: 연결 값을 DE_BINDINGS 에서 찾지 않고 등록 서비스 행에서 만든다.
// 그 밖의 id 는 견본(개발 시드) 모델이고 연결은 DE_BINDINGS 그대로다.
import type { Binding } from "@/lib/de/bindings"
import { bindingFor } from "@/lib/de/bindings"
import { getModel } from "@/lib/registry-data"

import { getRegistration } from "./registrations"

const REGISTERED = /^reg-([1-9][0-9]*)$/

export type DeployTarget =
  | { kind: "registered"; model: { id: string; name: string }; binding: Binding }
  | { kind: "sample"; model: { id: string; name: string }; binding: Binding | null }
  | { kind: "not_found" }
  | { kind: "unavailable"; message: string }

/** 올린 판 id(`reg-<n>`)의 판 번호. 아니면 null. */
export function registeredVersionOf(id: string): number | null {
  const m = REGISTERED.exec(id)
  return m ? Number(m[1]) : null
}

/** 추론 화면 id 를 모델 이름 · 연결로 푼다. 올린 판은 등록 서비스가 준 짝 번호를 쓴다(지어내지 않음). */
export async function resolveDeployTarget(id: string): Promise<DeployTarget> {
  const versionId = registeredVersionOf(id)
  if (versionId === null) {
    const model = getModel(id)
    if (!model) return { kind: "not_found" }
    return { kind: "sample", model: { id: model.id, name: model.name }, binding: bindingFor(id) }
  }
  const r = await getRegistration(versionId)
  if (r.kind === "not_found") return { kind: "not_found" }
  if (r.kind === "unreachable") return { kind: "unavailable", message: "등록 서버에 연결하지 못해 등록한 모델 버전을 불러오지 못했습니다" }
  if (r.kind === "error") return { kind: "unavailable", message: `등록 서버 오류(${r.code})` }
  return {
    kind: "registered",
    model: { id, name: r.item.name },
    binding: { versionId: r.item.ai_model_version_id, compositionId: r.item.aas_composition_id },
  }
}
