// CSV 안의 정답 열을 알아본다(0192 설계 4-2-1). 정답 열은 모델에 보내지 않고 오차를 셈하는 데만 쓴다. 순수 함수, React 없음.
import type { OutputField } from "./contract"

// 입력 칸이 아닌 CSV 열 가운데 출력 칸 이름과 같은 열. 정답 출력(isTarget)의 이름을 먼저 찾고, 없으면 나머지 출력 순서대로. 없으면 null.
export function findAnswerColumn(csvHeader: string[], inputNames: string[], outputs: OutputField[]): string | null {
  const inputs = new Set(inputNames)
  const candidates = new Set(csvHeader.filter((h) => !inputs.has(h)))
  const ordered = [...outputs.filter((o) => o.isTarget), ...outputs.filter((o) => !o.isTarget)]
  return ordered.find((o) => candidates.has(o.name))?.name ?? null
}

// 그 열의 값을 줄 순서대로. 열이 없는 줄은 undefined.
export function answerValues(rows: Record<string, unknown>[], column: string): unknown[] {
  return rows.map((r) => r[column])
}
