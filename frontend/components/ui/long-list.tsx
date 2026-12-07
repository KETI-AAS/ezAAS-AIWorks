"use client"

// 긴 목록 접기 — 어느 화면이든 같은 규칙(사람 12-07): 20줄이 넘으면 앞 다섯 줄 + 「모두 보기(N줄)」/「접기」.
import { useState } from "react"

export const LONG_LIST_OVER = 20
export const LONG_LIST_HEAD = 5

/** shown 만 그리고, toggle 을 목록 아래에 둔다. foldOver 줄 이하면 다 보이고 toggle 은 null. */
export function useLongList<T>(rows: T[], foldOver: number = LONG_LIST_OVER) {
  const [all, setAll] = useState(false)
  const long = rows.length > foldOver
  return {
    shown: long && !all ? rows.slice(0, LONG_LIST_HEAD) : rows,
    toggle: long ? (
      <button type="button" className="self-start text-xs font-medium text-primary underline-offset-4 hover:underline" aria-expanded={all} onClick={() => setAll(!all)} data-testid="show-all-rows">
        {all ? "접기" : `모두 보기(${rows.length}줄)`}
      </button>
    ) : null,
  }
}
