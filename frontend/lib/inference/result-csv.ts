// 결과 표를 CSV 글로 만든다. 표 부품(화면에 담긴 줄)과 파일 결과(전체 줄)가 같은 칸 규칙을 쓰도록 한 곳에 둔다. 순수 함수.
import type { OutputField } from "./contract"
import { toCsv } from "./csv"

type Row = Record<string, unknown>

// 엔진 답 JSON 값의 글. 수 → String(v), 글 → 그대로, 참거짓 → true · false, 그 밖 → null.
export function valueText(v: unknown): string | null {
  if (typeof v === "number") return String(v)
  if (typeof v === "string") return v
  if (typeof v === "boolean") return v ? "true" : "false"
  return null
}

// 언어별 이름 중 ko → en → und 순으로 첫 이름. 없으면 null.
export function pickName(names: Record<string, string> | undefined): string | null {
  if (!names) return null
  for (const lang of ["ko", "en", "und"]) {
    const n = names[lang]
    if (typeof n === "string" && n !== "") return n
  }
  return null
}

// 이름 표(labelNames)가 있으면 값 글로 찾는다. 없으면 지금 길: label 결과 칸에 labels 가 있고 값이 그 순번이면 이름. 아니면 null(값 그대로).
export function labelName(o: OutputField, v: unknown): string | null {
  if (o.labelNames) {
    const key = valueText(v)
    return key === null || !Object.hasOwn(o.labelNames, key) ? null : pickName(o.labelNames[key])
  }
  if (o.kind !== "label" || !o.labels) return null
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < o.labels.length ? o.labels[v] : null
}

// probabilityOf 값의 이름. 같은 계약의 이름 표에 없으면 null.
function probabilityName(of: string, all: OutputField[]): string | null {
  for (const t of all) {
    const n = t.labelNames && Object.hasOwn(t.labelNames, of) ? pickName(t.labelNames[of]) : null
    if (n !== null) return n
  }
  return null
}

// 확률 칸 머리 뒤에 붙이는 글. probabilityOf 가 없으면 null.
export function probabilityHeadNote(o: OutputField, all: OutputField[]): string | null {
  if (!o.probabilityOf) return null
  const n = probabilityName(o.probabilityOf, all)
  return n !== null ? ` — 「${n}」 확률` : ` — 「${o.probabilityOf}」 의 확률`
}

// 확률 값 앞에 붙이는 말: 어느 값일 확률인지. 예측한 라벨이 아니라 명세가 정한 한 값이다. 명세에 없으면 null.
export function probabilitySubject(o: OutputField, all: OutputField[]): string | null {
  return o.probabilityOf ? `「${probabilityName(o.probabilityOf, all) ?? o.probabilityOf}」일 확률` : null
}

// 결과 칸 머리 아래 뜻 한 줄. 명세에 있는 것만 말한다. 할 말이 없으면 "".
export function columnHelp(o: OutputField, all: OutputField[]): string {
  const parts: string[] = []
  if (o.kind === "probability") {
    const subject = probabilitySubject(o, all)
    if (subject) parts.push(`예측과 상관없이 ${subject}`)
    else if (!o.description) parts.push("어느 값의 확률인지 명세에 없음")
  } else if (o.labels?.length) {
    parts.push(`모델이 예측한 값 · 가능한 값 ${o.labels.slice(0, 6).join(", ")}${o.labels.length > 6 ? " …" : ""}`)
  } else if (o.labelNames) {
    parts.push("모델이 예측한 값")
  }
  if (o.description) parts.push(`명세 설명: ${o.description}`)
  return parts.join(" · ")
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
  const labelCols = outputs.filter((o) => o.labelNames || (o.kind === "label" && o.labels))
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
