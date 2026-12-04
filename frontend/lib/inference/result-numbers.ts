// 걸음 ③ 결과 카드의 제목과 숫자 칸 셋. 순수 함수, React 없음.
import type { ResultKind } from "./run-machine"
import type { ResultView } from "./result-view"

// 과제별 제목. 값이 파일로만 남았거나 표 · 파일 모델이면 그냥 「결과」.
export function resultTitle(view: ResultView, kind: ResultKind, count: number): string {
  if (kind !== "rows") return "결과"
  if (view === "regression") return count > 1 ? `예측값 ${count}개를 냈습니다` : "예측값을 냈습니다"
  if (view === "classification") return "판정 결과"
  return "결과"
}

export type ResultNumbers = {
  // 엔진이 잰 모델 처리 시간(ms). 엔진이 주지 않았으면 null — 칸을 숨긴다.
  modelMs: number | null
  // 화면이 처음부터 잰 전체 시간(초, 소수 한 자리 글). 깨우기 · 기다림을 포함한다. 못 쟀으면 null.
  totalSeconds: string | null
  // 학습 범위 밖이던 입력 줄 수. 모르면 null.
  outOfRange: number | null
}

export function resultNumbers(p: {
  executionMs: number | null
  elapsedFromDe: boolean
  elapsedMs: number | null
  reattached: boolean
  startedAt: number | null
  endedAt: number | null
  outOfRange: number[] | undefined
}): ResultNumbers {
  // 다시 붙은 실행은 처음부터 잰 시간이 없고, elapsedMs 도 엔진 값이라 전체 시간으로 쓰지 않는다.
  const measured = !p.reattached && p.startedAt !== null && p.endedAt !== null ? Math.max(0, p.endedAt - p.startedAt) : null
  return {
    modelMs: p.elapsedFromDe ? p.elapsedMs : p.executionMs,
    totalSeconds: measured === null ? null : (measured / 1000).toFixed(1),
    outOfRange: p.outOfRange ? p.outOfRange.length : null,
  }
}
