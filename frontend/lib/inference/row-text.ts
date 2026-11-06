// 직접 입력(칸마다 글자)과 JSON 입력(줄 배열) 사이를 오가는 변환. React 없음.
import type { InputField } from "./contract"

export type TextRow = Record<string, string>

export const emptyRow = (inputs: InputField[]): TextRow => Object.fromEntries(inputs.map((f) => [f.name, ""]))

function typed(f: InputField, text: string): unknown {
  if (f.dtype === "float" || f.dtype === "int") {
    const n = Number(text)
    return Number.isFinite(n) ? n : text
  }
  if (f.dtype === "bool") return text === "true" ? true : text === "false" ? false : text
  if (f.dtype === "category") {
    // 표 탭과 같은 값을 보내도록 checkRows 와 같은 변환을 쓴다.
    const map = f.valueMapping
    return map && Object.prototype.hasOwnProperty.call(map, text) ? map[text] : text
  }
  if (f.dtype === "string") return text
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

// 비어 있는 칸은 뺀다. 형을 못 맞추는 글자는 글자 그대로 둔다(JSON 탭에서 고칠 수 있게).
export function rowsToJsonText(inputs: InputField[], rows: TextRow[]): string {
  const out = rows.map((row) => {
    const o: Record<string, unknown> = {}
    for (const f of inputs) {
      const text = (row[f.name] ?? "").trim()
      if (text !== "") o[f.name] = typed(f, text)
    }
    return o
  })
  return JSON.stringify(out, null, 2)
}

export type ParsedJson = { ok: true; rows: Record<string, unknown>[] } | { ok: false; message: string }

export function parseJsonRows(text: string): ParsedJson {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { ok: false, message: "올바른 JSON 이 아닙니다. 줄 배열 [{...}, ...] 로 적습니다." }
  }
  const isRecord = (x: unknown) => typeof x === "object" && x !== null && !Array.isArray(x)
  if (!Array.isArray(v) || v.length === 0 || !v.every(isRecord)) {
    return { ok: false, message: "객체의 배열이어야 하고 한 줄 이상 있어야 합니다. 예: [{\"칸\": 값}]" }
  }
  return { ok: true, rows: v as Record<string, unknown>[] }
}

// 모델에 넣는 값(예 0)을 표 칸의 범주(예 L)로 되돌린다. 해당 없으면 null.
function categoryLabel(f: InputField, v: unknown): string | null {
  if (f.dtype !== "category" || !f.valueMapping) return null
  for (const [label, mapped] of Object.entries(f.valueMapping)) if (mapped === v) return label
  return null
}

// JSON 탭 → 직접 입력. 계약에 있는 칸만 가져온다. 배열이 아니면 null.
export function jsonToRows(inputs: InputField[], text: string): TextRow[] | null {
  const p = parseJsonRows(text)
  if (!p.ok) return null
  return p.rows.map((r) => {
    const row = emptyRow(inputs)
    for (const f of inputs) {
      const v = r[f.name]
      if (v === undefined || v === null) continue
      row[f.name] = categoryLabel(f, v) ?? (typeof v === "object" ? JSON.stringify(v) : String(v))
    }
    return row
  })
}

// JSON 탭의 글자 → 줄 수와 보낼 때의 바이트 수. 읽을 수 없으면 null. 렌더마다 부르지 않고 useMemo 로 감싼다.
export function jsonBodyStats(text: string): { rows: number; bytes: number } | null {
  const p = parseJsonRows(text)
  return p.ok ? { rows: p.rows.length, bytes: new TextEncoder().encode(JSON.stringify(p.rows)).length } : null
}
