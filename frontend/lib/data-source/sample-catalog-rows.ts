/**
 * 찾아보기 · 상세 · 관리 화면의 견본 전용 값. sample.ts 만 import 한다.
 * 견본 모듈에 없는 갈래(준비 안 된 모델 등)를 화면에서 볼 수 있게 여기서만 지어낸다.
 */
import { datasetNameFields } from "@/lib/works/dataset-name"

import type { Dataset, InferenceEntry, SourceFields } from "./contract"

/** 견본의 산업 분야는 진짜 값이다(「기타」 포함). */
export const SAMPLE_FIELDS: SourceFields = { industry: true }

/** 저장된 이름이 따로 있는 견본 줄. 견본 이름은 등록할 때 적은 제목 자리로 간다. */
const STORED_NAMES: Record<string, string> = {
  "sensor-logs": "urn:sample:dataset:sensor-logs",
}

export function sampleDatasetName(d: { id: string; name: string }): Pick<Dataset, "name" | "aasName"> {
  const stored = STORED_NAMES[d.id]
  return stored ? datasetNameFields(stored, d.name) : { name: d.name }
}

const NOT_READY: Record<string, InferenceEntry> = {
  "surface-defect-classifier": { state: "no_contract", missing: 2, source: "aas" },
}

export function sampleInference(modelId: string): InferenceEntry {
  return NOT_READY[modelId] ?? { state: "ready" }
}
