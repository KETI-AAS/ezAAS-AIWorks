// 추론 준비 상태의 모양과 안 되는 까닭 문장. 서버와 화면이 같이 쓴다.
export type InferenceEntry =
  | { state: "ready" }
  | { state: "no_contract"; missing: number; source: "aas" | "engine"; detail?: string }
  | { state: "no_binding" }

export function inferenceReason(entry: InferenceEntry): string | null {
  if (entry.state === "no_contract") {
    if (entry.source === "engine") return `AI 엔진 서빙 명세로 추론할 수 없습니다 — ${entry.detail ?? ""}`
    return `AAS 에 추론 입력 정보가 없습니다 (빠진 항목 ${entry.missing}개)`
  }
  if (entry.state === "no_binding") return "AI 엔진에 연결되지 않은 모델입니다"
  return null
}
