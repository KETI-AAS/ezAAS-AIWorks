// 결과를 어느 과제 화면으로 그릴지 고른다(0192 설계 4-1). 순수 함수, React 없음.
import { isTableContract, type InferenceContract, type OutputField } from "./contract"

export type ResultView = "regression" | "classification" | "file" | "table"

const CLASSIFICATION = new Set(["binary_classification", "multiclass_classification"])

const hasLabels = (o: OutputField): boolean => (o.labels?.length ?? 0) > 0 || !!o.labelNames || !!o.probabilityOf
const isNumber = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v)

// predictions 는 엔진이 준 낱값 그대로(recordsOf 로 객체를 만들기 전)를 받는다.
// 회귀로 정해지면 분류 판정 · 확률 막대는 그리지 않는다.
export function resultViewOf(contract: InferenceContract, predictions: unknown[]): ResultView {
  const type = contract.problemType
  if (type === "regression") return "regression"
  if (type !== null && CLASSIFICATION.has(type)) return "classification"
  const table = isTableContract(contract)
  // 문제 종류를 모르는 글(예 object_detection)은 아래 표 · 파일 가름만 따른다.
  if (type !== null || !table) return table ? "table" : "file"
  const plain = contract.outputs.every((o) => !hasLabels(o))
  return plain && predictions.length > 0 && predictions.every(isNumber) ? "regression" : "table"
}
