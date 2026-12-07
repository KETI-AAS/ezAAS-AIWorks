// 반복 횟수 · 나무 개수 칸의 이름과, 세부 설정에서 기본값과 다르게 적은 칸 세기. 순수 모듈.
import { toNumber, type ParamField } from "./params"
import type { TrainForm } from "./request-body"

// 엔진 deploy/images/train-base/aas_train/trainers.py 91-94 의 진행 총 횟수 칸과 같다.
export function countParam(algorithm: string): string {
  return algorithm === "catboost" ? "iterations" : "n_estimators"
}

export function countLabel(algorithm: string): string {
  return algorithm === "catboost" ? "반복 횟수 (Iterations)" : "트리 개수 (Estimators)"
}

// 횟수의 낱말: 반복 횟수는 「회」, 나무 개수는 「개」.
export function countUnit(algorithm: string): string {
  return algorithm === "catboost" ? "회" : "개"
}

function sameAsDefault(f: ParamField, text: string | undefined): boolean {
  if (text === undefined) return true
  if (f.kind === "choice") return text === f.defaultText
  const n = toNumber(text)
  const d = toNumber(f.defaultText)
  return n !== null && d !== null && n === d
}

// 횟수 칸을 뺀 설정 가운데 엔진 기본값과 다르게 적힌 칸 수. 요약 글이 세부 설정을 바꿨는지 말할 때 쓴다.
export function changedOthers(form: TrainForm, params: ParamField[], algorithm: string): number {
  const count = countParam(algorithm)
  return params.filter((f) => f.name !== count && !sameAsDefault(f, form.params[f.name])).length
}
