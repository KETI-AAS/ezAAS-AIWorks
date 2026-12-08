// 6단계 화면의 순수 계산: 검증 몫이 모자란지 · 시작 전 요약 글. React · fetch 를 모른다.
import { countLabel, countParam, countUnit } from "./intensity"
import { toNumber } from "./params"
import type { TrainForm } from "./request-body"

// 합격 임계값이 적혀 있는데 검증 비율이 0 이하이면 엔진이 거절한다(검증 행이 있어야 임계값을 잰다).
export function validMissing(form: TrainForm): boolean {
  if (form.threshold.trim() === "") return false
  const valid = toNumber(form.ratioValid)
  return valid === null || valid <= 0
}

const percent = (text: string): string => {
  const n = toNumber(text)
  return n === null ? "?" : String(Number((n * 100).toFixed(1)))
}

// 시작 전 요약 한 줄 셋: 횟수(칸에 적힌 값 그대로) · 몫 셋 · 문턱. others 는 세부 설정에서 바꾼 칸 수.
export function summaryLines(form: TrainForm, algorithm: string, others: number): string[] {
  const count = (form.params[countParam(algorithm)] ?? "").trim()
  const changed = others > 0 ? ` · 세부 설정 ${others}개 바꿈` : ""
  const fromAas = Object.values(form.paramOrigins ?? {}).filter((o) => o.source === "aas").length
  const origin = fromAas > 0 ? ` · 처음 값 ${fromAas}개는 모델 AAS 학습 설정에서` : ""
  const strength = `${countLabel(algorithm)} ${count === "" ? "비어 있음" : `${count} ${countUnit(algorithm)}`}${changed}${origin}`
  const split = `학습 ${percent(form.ratioTrain)} / 검증 ${percent(form.ratioValid)} / 테스트 ${percent(form.ratioTest)} %`
  const gate = form.threshold.trim() === "" ? "합격 임계값 없음 — 숫자만 냅니다" : `합격 임계값 ${form.threshold.trim()}`
  return [strength, split, gate]
}
