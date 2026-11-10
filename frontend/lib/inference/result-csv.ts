// 결과 표를 CSV 글로 만든다. 표 부품(화면에 담긴 줄)과 파일 결과(전체 줄)가 같은 칸 규칙을 쓰도록 한 곳에 둔다. 순수 함수.
import type { OutputField } from "./contract"
import { toCsv } from "./csv"

type Row = Record<string, unknown>

// label 결과 칸에 labels 가 있고 값이 그 순번이면 이름을 보인다. 아니면 null(값 그대로).
export function labelName(o: OutputField, v: unknown): string | null {
  if (o.kind !== "label" || !o.labels) return null
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < o.labels.length ? o.labels[v] : null
}

// 계약에 없는데 답에 더 있는 칸 이름(처음 나온 순서).
export function extraKeys(outputs: OutputField[], records: Row[]): string[] {
  const seen = new Set(outputs.map((o) => o.name))
  const extras: string[] = []
  for (const r of records)
    for (const k of Object.keys(r))
      if (!seen.has(k)) {
        seen.add(k)
        extras.push(k)
      }
  return extras
}

// 줄 · 입력 칸 · 계약 출력 칸 · 라벨 이름 칸 · 답에 더 있는 칸 순서. inputRows 는 records 와 줄이 같아야 한다.
export function resultCsvText({
  outputs,
  records,
  inputRows,
  inputColumns,
}: {
  outputs: OutputField[]
  records: Row[]
  inputRows?: Row[]
  inputColumns?: string[]
}): string {
  const extras = extraKeys(outputs, records)
  const inCols = inputRows ? (inputColumns ?? Object.keys(inputRows[0] ?? {})) : []
  const labelCols = outputs.filter((o) => o.kind === "label" && o.labels)
  const headers = ["줄", ...inCols, ...outputs.map((o) => o.name), ...labelCols.map((o) => `${o.name}_이름`), ...extras]
  const body = records.map((r, i) => [
    i + 1,
    ...inCols.map((c) => inputRows?.[i]?.[c]),
    ...outputs.map((o) => (o.name in r ? r[o.name] : "")),
    ...labelCols.map((o) => labelName(o, r[o.name]) ?? ""),
    ...extras.map((k) => r[k]),
  ])
  return toCsv(headers, body)
}
