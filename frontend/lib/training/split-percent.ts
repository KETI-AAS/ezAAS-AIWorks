// 학습 · 검증 · 시험 비율 글자 ↔ 막대 손잡이 둘(% 정수, 5 단위). 순수 모듈.
import { toNumber } from "./params"
import type { TrainForm } from "./request-body"

const STEP = 5
const MIN_TRAIN = 5
const MIN_TEST = 5

const toPercent = (text: string): number => {
  const n = toNumber(text)
  return n === null ? 0 : n * 100
}
const snap = (p: number): number => Math.round(p / STEP) * STEP

// 정수 % → 비율 글자. 100 으로 나눈 값의 toString 이 떠돌이 소수가 되지 않게 소수 둘째 자리까지만 잡는다.
const ratioText = (percent: number): string => String(Number((percent / 100).toFixed(2)))

// a = 학습 %, b = 학습 + 검증 %. 둘 다 5 단위로 반올림한다.
export function toHandles(form: TrainForm): [number, number] {
  const train = toPercent(form.ratioTrain)
  const valid = toPercent(form.ratioValid)
  return [snap(train), snap(train + valid)]
}

// 손잡이 둘 → 비율 세 글자. 학습 ≥ 5, 시험 ≥ 5, 검증 ≥ 0 이 되게 묶고 셋 합은 늘 100 %.
export function fromHandles(a: number, b: number): Pick<TrainForm, "ratioTrain" | "ratioValid" | "ratioTest"> {
  const train = Math.min(100 - MIN_TEST, Math.max(MIN_TRAIN, snap(a)))
  const end = Math.min(100 - MIN_TEST, Math.max(train, snap(b)))
  return {
    ratioTrain: ratioText(train),
    ratioValid: ratioText(end - train),
    ratioTest: ratioText(100 - end),
  }
}
