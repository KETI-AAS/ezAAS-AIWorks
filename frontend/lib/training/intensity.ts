// 학습 강도(빠른 · 정밀) ↔ 반복 횟수 · 나무 개수 칸. 순수 모듈.
import type { ParamField } from "./params"
import { toNumber } from "./params"
import type { TrainForm } from "./request-body"

export type Intensity = "quick" | "precise"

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

// 빠른 = 반복 칸을 엔진 기본값 글자로 되돌림(다른 칸은 그대로). 정밀 = 그대로.
export function applyIntensity(form: TrainForm, intensity: Intensity, params: ParamField[], algorithm: string): TrainForm {
  if (intensity === "precise") return form
  const name = countParam(algorithm)
  const field = params.find((f) => f.name === name)
  if (field === undefined) return form
  return { ...form, params: { ...form.params, [name]: field.defaultText } }
}

// 모든 설정 칸이 기본값이면 빠른, 하나라도 다르면 정밀.
export function intensityOf(form: TrainForm, params: ParamField[], algorithm: string): Intensity {
  const name = countParam(algorithm)
  const countField = params.find((f) => f.name === name)
  if (countField !== undefined && !sameAsDefault(countField, form.params[name])) return "precise"
  return params.every((f) => sameAsDefault(f, form.params[f.name])) ? "quick" : "precise"
}
