/**
 * 찾아보기 · 상세 · 관리 화면의 견본 전용 값. sample.ts 만 import 한다.
 * 견본 모듈에 없는 갈래(준비 안 된 모델 등)를 화면에서 볼 수 있게 여기서만 지어낸다.
 */
import type { InferenceEntry } from "./contract"

const NOT_READY: Record<string, InferenceEntry> = {
  "surface-defect-classifier": { state: "no_contract", missing: 2, source: "aas" },
}

export function sampleInference(modelId: string): InferenceEntry {
  return NOT_READY[modelId] ?? { state: "ready" }
}
