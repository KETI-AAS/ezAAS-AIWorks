// 입력 표에서 고른 줄을 한꺼번에 지우는 계산. 순수 모듈.

// 고른 줄(0부터)을 뺀 줄 목록. 전부 지우면 빈 줄 하나를 둔다 — 표에는 늘 한 줄 이상이 있어야 한다(줄마다 지우기도 마지막 한 줄은 못 지운다).
export function removeSelected<T>(rows: readonly T[], selected: ReadonlySet<number>, blank: () => T): T[] {
  const kept = rows.filter((_, i) => !selected.has(i))
  return kept.length > 0 ? kept : [blank()]
}

// 화면에 그린 줄(앞 shown 줄) 안의 고른 번호만, 중복 없이 오름차순으로.
export function pickedWithin(picked: readonly number[], shown: number): number[] {
  return [...new Set(picked)].filter((i) => Number.isInteger(i) && i >= 0 && i < shown).sort((a, b) => a - b)
}

export const allIndexes = (shown: number): number[] => Array.from({ length: shown }, (_, i) => i)
