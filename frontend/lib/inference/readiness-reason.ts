// 추론 준비 상태의 모양과 안 되는 까닭 문장. 서버와 화면이 같이 쓴다.
export type InferenceEntry =
  | { state: "ready" }
  | { state: "no_contract"; missing: number; source: "aas" | "engine"; detail?: string }
  | { state: "no_binding" }

export function inferenceReason(entry: InferenceEntry): string | null {
  if (entry.state === "no_contract") {
    if (entry.source === "engine") return entry.detail ? `지금은 추론할 수 없습니다 — ${entry.detail}` : "지금은 추론할 수 없습니다"
    return `AAS 에 추론 입력 정보가 없습니다 (빠진 항목 ${entry.missing}개)`
  }
  if (entry.state === "no_binding") return "AI 엔진에 연결되지 않은 모델입니다"
  return null
}

// 서버 페이지가 정한 판정(InferenceEntry)을 「다음 할 일」 단추의 상태로 옮긴다(0143). 판정 규칙은 위 한 곳이다.
export function inferViewOfEntry(entry: InferenceEntry): { state: "ready" | "not_ready"; reason: string | null } {
  return entry.state === "ready" ? { state: "ready", reason: null } : { state: "not_ready", reason: inferenceReason(entry) }
}
