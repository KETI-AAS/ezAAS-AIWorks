import type { InferenceEntry } from "@/lib/data-source/contract"

/** 추론 가능 판정을 화면에 그리는 말. 판정 자체는 자료 입구가 준다. */
export type InferenceView = { ready: boolean; label: string; reason: string | null }

function reasonOf(entry: Exclude<InferenceEntry, { state: "ready" }>): string {
  if (entry.state === "no_binding") return "AI 엔진에 연결되지 않은 모델이에요."
  if (entry.source === "aas") return `AAS에 추론 입력 정보가 없어요 (빠진 항목 ${entry.missing}개).`
  return entry.detail ? `AI 엔진 서빙 명세로 추론할 수 없어요 — ${entry.detail}` : "AI 엔진 서빙 명세로 추론할 수 없어요."
}

/** 판정이 없으면(아직 모름) null — 배지를 그리지 않고 단추도 막지 않는다. */
export function inferenceView(entry: InferenceEntry | null | undefined): InferenceView | null {
  if (!entry) return null
  if (entry.state === "ready") return { ready: true, label: "추론 가능", reason: null }
  return { ready: false, label: "추론 준비 안 됨", reason: reasonOf(entry) }
}
