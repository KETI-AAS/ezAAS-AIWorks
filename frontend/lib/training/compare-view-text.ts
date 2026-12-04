// 7단계 전후 비교 줄의 글 · 막대 너비. 순수 모듈(React 를 모른다).
// 지표 숫자는 반올림하지 않는다. 차이만 계산한 값이라 부동소수 잡음(0.09999999999999998)을 12 자리에서 걷어 낸다.
import { metricName } from "./korean-names"
import type { CompareRow } from "./compare"
import { valueText } from "./report-view"

export type CompareLine = {
  name: string
  label: string
  direction: "낮을수록 좋음" | "높을수록 좋음"
  beforeText: string
  afterText: string
  diffText: string
  better: CompareRow["better"]
  // 막대 너비(0 ~ 100 %). 막대를 쓰지 않는 줄은 null.
  beforeWidth: number | null
  afterWidth: number | null
}

const clampPercent = (v: number): number => Math.min(100, Math.max(0, v * 100))

export function diffText(diff: number): string {
  const clean = Number(diff.toPrecision(12))
  const text = valueText(clean).text
  return clean > 0 ? `+${text}` : text
}

export function compareLines(rows: CompareRow[], ratioScale: boolean): CompareLine[] {
  return rows.map((r) => ({
    name: r.name,
    label: r.label,
    direction: metricName(r.name).better === "낮을수록" ? "낮을수록 좋음" : "높을수록 좋음",
    beforeText: valueText(r.before).text,
    afterText: valueText(r.after).text,
    diffText: diffText(r.diff),
    better: r.better,
    beforeWidth: ratioScale ? clampPercent(r.before) : null,
    afterWidth: ratioScale ? clampPercent(r.after) : null,
  }))
}
