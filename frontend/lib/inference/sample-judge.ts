// 견본 CSV 가 명세와 맞는지 가린다. 순수 함수, 열 이름은 정확히 같아야 하고 맞춰 바꾸지 않는다.
import type { InputField } from "./contract"
import { csvToInputRows, type ParsedCsv } from "./csv"

export type SampleVerdict = { rows: Record<string, string>[] } | { missing: string[] } | null

export function judgeSample(inputs: InputField[], parsed: Pick<ParsedCsv, "headers" | "rows">): SampleVerdict {
  const r = csvToInputRows(inputs, parsed)
  if (r.missingRequired.length > 0) return { missing: r.missingRequired }
  return r.rows.length === 0 ? null : { rows: r.rows }
}
