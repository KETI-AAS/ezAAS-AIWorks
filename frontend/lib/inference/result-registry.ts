// 결과 kind → 값을 보이는 방법. 모르는 kind 는 압축 JSON.
import type { ComponentType } from "react"

import { BoxesResult } from "@/components/deploy-engine/inference/results/boxes-result"
import { LabelResult, ProbabilityResult } from "@/components/deploy-engine/inference/results/label-result"
import { SegmentsResult } from "@/components/deploy-engine/inference/results/segments-result"
import { TranscriptResult } from "@/components/deploy-engine/inference/results/transcript-result"
import type { ResultPartProps } from "@/components/deploy-engine/inference/results/types"

import type { OutputField } from "./contract"

export const compactJson = (v: unknown): string => {
  if (v === undefined) return ""
  try {
    return JSON.stringify(v) ?? ""
  } catch {
    return String(v)
  }
}

const asText = (v: unknown): string =>
  v === null || v === undefined ? "" : typeof v === "object" ? compactJson(v) : String(v)

const asPercent = (v: unknown): string =>
  typeof v === "number" && Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : asText(v)

const BY_KIND: Record<string, (v: unknown) => string> = {
  value: asText,
  label: asText,
  probability: asPercent,
  boxes: compactJson,
  transcript: compactJson,
  segments: compactJson,
}

// 파일 입력 모델의 결과를 그리는 부품. 여기 없는 kind 는 압축 JSON 글자로 보인다.
const PART_BY_KIND: Record<string, ComponentType<ResultPartProps>> = {
  label: LabelResult,
  probability: ProbabilityResult,
  boxes: BoxesResult,
  transcript: TranscriptResult,
  segments: SegmentsResult,
}
export const resultPartFor = (kind: string): ComponentType<ResultPartProps> | undefined => PART_BY_KIND[kind]

export function formatOutput(output: Pick<OutputField, "kind">, value: unknown): string {
  return (BY_KIND[output.kind] ?? compactJson)(value)
}
