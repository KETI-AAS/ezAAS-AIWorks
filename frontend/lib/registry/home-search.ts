// 홈 찾기 · 거르기의 순수 함수. React 없음.
// 찾기(이름 · 태그)는 서버가 한다 — 여기는 주소의 찾는 글 읽기와, 받은 줄을 드롭다운 필터로 좁히는 일만 한다.
import { taskWord } from "@/lib/register/code-words"
import type { Dataset, Model } from "@/lib/registry-data"

/** 서비스 q 의 상한과 같다(services/model-registry main.py). */
export const HOME_QUERY_MAX = 100

/** 주소의 q → 서버에 보낼 찾는 글. 제어 글자는 빈칸으로, 앞뒤 빈칸은 떼고, 상한에서 자른다. */
export function readHomeQuery(raw: string | string[] | undefined): string {
  const text = (Array.isArray(raw) ? raw[0] : raw) ?? ""
  return text.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, HOME_QUERY_MAX).trim()
}

// 진짜 줄에는 산업 분야 칸이 없고 데이터 유형은 모를 수 있다 — 모르는 값은 어느 선택지에도 넣지 않는다.
export function homeFacetValues(row: Model | Dataset): Record<string, string[]> {
  return { industry: [], dataType: row.dataTypeUnknown ? [] : [row.dataType], task: [taskWord(row.task)] }
}

/** 고른 값이 있는 칸마다 그 가운데 하나라도 맞는 줄만. 아무것도 안 골랐으면 모두. */
export function matchesSelected(values: Record<string, string[]>, selected: Record<string, string[]>): boolean {
  return Object.entries(selected).every(([id, wanted]) => wanted.length === 0 || wanted.some((w) => values[id]?.includes(w)))
}
