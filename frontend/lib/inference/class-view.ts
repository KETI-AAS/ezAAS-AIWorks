// 분류 결과 화면이 쓰는 값: 판정 글 · 클래스별 확률 · 라벨별 개수. 순수 함수, React 없음.
import type { OutputField } from "./contract"
import { labelName, probabilitySubject } from "./result-csv"
import { formatOutput } from "./result-registry"

type Row = Record<string, unknown>

// 이름 표가 있으면 「정상 (0)」 꼴, 없으면 받은 값 그대로.
export function labelText(o: OutputField, v: unknown): string {
  const name = labelName(o, v)
  return name !== null ? `${name} (${String(v)})` : formatOutput(o, v)
}

export type Verdict = { name: string; text: string }

// 판정 칸(확률이 아닌 출력 칸) 값. 첫 줄에 없는 칸은 뺀다.
export function verdictOf(first: Row, outputs: OutputField[]): Verdict[] {
  return outputs.filter((o) => o.kind !== "probability" && o.name in first).map((o) => ({ name: o.name, text: labelText(o, first[o.name]) }))
}

export type ProbabilityBar = { name: string; subject: string; value: number }

// 확률 칸 가운데 0~1 사이 수인 것. subject 는 「어느 값일 확률」 글 — 명세에 없으면 칸 이름.
export function probabilityBarsOf(first: Row, outputs: OutputField[]): ProbabilityBar[] {
  const bars: ProbabilityBar[] = []
  for (const o of outputs) {
    const v = first[o.name]
    if (o.kind === "probability" && typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1) {
      bars.push({ name: o.name, subject: probabilitySubject(o, outputs) ?? o.name, value: v })
    }
  }
  return bars
}

export type LabelCount = { text: string; count: number }

// 첫 판정 칸의 값별 줄 수. 많은 쪽이 먼저, 같으면 먼저 나온 쪽이 먼저. 판정 칸이 없으면 빈 목록.
export function labelCounts(records: Row[], outputs: OutputField[]): LabelCount[] {
  const o = outputs.find((x) => x.kind !== "probability")
  if (!o) return []
  const counts = new Map<string, LabelCount>()
  for (const r of records) {
    if (!(o.name in r)) continue
    const text = labelText(o, r[o.name])
    const hit = counts.get(text)
    if (hit) hit.count += 1
    else counts.set(text, { text, count: 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)
}
