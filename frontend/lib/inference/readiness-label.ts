// 추론 가능 표시를 한 곳에서 정한다. 목록 · 페어 카드 · 페어 상세가 같이 쓴다.
// 「추론 가능」은 서버가 실제로 준비됐다고 한 모델에만 붙는다. 브라우저 기록의 valid 는 쓰지 않는다.
import type { ModelValidationStatus } from "@/lib/model-validation-store"

export type ReadinessKind =
  | "checking"
  | "ready"
  | "not_ready"
  | "unknown"
  | "store_validating"
  | "store_invalid"

export type ReadinessInput = {
  loaded: boolean
  ready: boolean
  storeStatus: ModelValidationStatus | null | undefined
}

export const READINESS_TEXT: Record<ReadinessKind, string> = {
  checking: "추론 가능 여부 확인 중",
  ready: "추론 가능",
  not_ready: "추론 준비 안 됨",
  unknown: "추론 가능 여부 모름",
  store_validating: "추론 가능 여부 확인 중",
  store_invalid: "추론 준비 실패",
}

export function readinessKind({ loaded, ready, storeStatus }: ReadinessInput): ReadinessKind {
  if (loaded && ready) return "ready"
  if (storeStatus === "validating") return "store_validating"
  if (storeStatus === "invalid") return "store_invalid"
  if (loaded) return "not_ready"
  return "unknown"
}

export function readinessLabel(input: ReadinessInput): { kind: ReadinessKind; text: string } {
  const kind = readinessKind(input)
  return { kind, text: READINESS_TEXT[kind] }
}
