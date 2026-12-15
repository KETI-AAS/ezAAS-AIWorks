// 결과의 출처(DeployEngine 계약 13장). React 없음.
// real · simulated · unknown 만 안다. 값이 없거나 모르는 값은 unknown 이다. real 로 보지 않는다.
export type Provenance = "real" | "simulated" | "unknown"

export const SIMULATED_NOTE = "실제 모델이 낸 값이 아닙니다. 예시 결과입니다."
export const UNKNOWN_NOTE = "실제 모델이 낸 값인지 확인되지 않았습니다."

export function normalizeProvenance(v: unknown): Provenance {
  return v === "real" || v === "simulated" ? v : "unknown"
}

export type ProvenanceView = { kind: Provenance; title: string; note: string | null }

export function provenanceView(v: unknown): ProvenanceView {
  const kind = normalizeProvenance(v)
  if (kind === "real") return { kind, title: "추론 완료", note: null }
  if (kind === "simulated") return { kind, title: "예시 결과(실제 모델 값 아님)", note: SIMULATED_NOTE }
  return { kind, title: "실제 모델 값인지 모름", note: UNKNOWN_NOTE }
}

const RANK: Record<Provenance, number> = { real: 0, unknown: 1, simulated: 2 }

// 여러 조각의 출처를 하나로. real 이 아닌 쪽이 이기고, simulated 가 unknown 을 이긴다. 비어 있으면 unknown.
export function weakestProvenance(parts: unknown[]): Provenance {
  let worst: Provenance | null = null
  for (const p of parts) {
    const k = normalizeProvenance(p)
    if (worst === null || RANK[k] > RANK[worst]) worst = k
  }
  return worst ?? "unknown"
}

// 목록 줄에 붙일 한 단어.
export const provenanceWord = (v: unknown): string => {
  const k = normalizeProvenance(v)
  return k === "real" ? "실제 모델" : k === "simulated" ? "예시" : "모름"
}

// 관리자 작업 목록 · 알림 종의 성공 뒤에 붙는 말. real 이면 null.
export const successSuffix = (v: unknown): string | null => {
  const k = normalizeProvenance(v)
  return k === "real" ? null : k === "simulated" ? "대역" : "출처 모름"
}
