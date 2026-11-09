// 엔진 답이 줄마다 낱값이면 하나뿐인 출력 이름에 짝지어 객체로 싼다. 순수 함수, 그 밖에는 손대지 않는다.
import type { OutputField } from "./contract"

const isScalar = (p: unknown) => typeof p !== "object" || p === null

export function recordsOf(predictions: unknown[], outputs: OutputField[], answerShape: "scalar" | "record" | null): unknown[] {
  if (answerShape !== "scalar" || outputs.length !== 1) return predictions
  if (!predictions.every(isScalar)) return predictions
  return predictions.map((p) => ({ [outputs[0].name]: p }))
}
