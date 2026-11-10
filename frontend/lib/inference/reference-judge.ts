// 묶음의 기준 입력(JSON 줄)이 명세와 맞는지 가린다. 순수 함수. 이름은 정확히 같아야 하고 맞춰 바꾸지 않는다.
import type { InputField } from "./contract"
import { judgeSample } from "./sample-judge"

export type ReferenceVerdict =
  | { rows: Record<string, string>[]; ignored: string[] }
  | { missing: string[] }
  | { wrongType: string[] }
  | { notRows: true }

type Row = Record<string, unknown>

const isPlainObject = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

function cellText(v: unknown): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "string") return v
  if (typeof v === "object") return JSON.stringify(v)
  return String(v)
}

// 명세 dtype 과 JSON 값 형이 맞는가. 그 밖 dtype 은 무엇이든 받는다.
function fits(dtype: string, v: unknown): boolean {
  switch (dtype) {
    case "float":
      return typeof v === "number" && Number.isFinite(v)
    case "int":
      return typeof v === "number" && Number.isInteger(v)
    case "bool":
      return typeof v === "boolean"
    case "string":
    case "category":
      return typeof v === "string"
    default:
      return true
  }
}

function wrongTypeNames(inputs: InputField[], rows: Row[]): string[] {
  return inputs
    .filter((f) => rows.some((r) => r[f.name] !== null && r[f.name] !== undefined && !fits(f.dtype, r[f.name])))
    .map((f) => f.name)
}

export function judgeReference(inputs: InputField[], rows: unknown[]): ReferenceVerdict {
  if (rows.length === 0 || !rows.every(isPlainObject)) return { notRows: true }
  const objects = rows as Row[]
  const headers: string[] = []
  for (const r of objects) for (const k of Object.keys(r)) if (!headers.includes(k)) headers.push(k)
  const cells = objects.map((r) => headers.map((h) => cellText(r[h])))
  const verdict = judgeSample(inputs, { headers, rows: cells })
  if (!verdict) return { notRows: true }
  if ("missing" in verdict) return verdict
  const wrong = wrongTypeNames(inputs, objects)
  if (wrong.length > 0) return { wrongType: wrong }
  const names = new Set(inputs.map((f) => f.name))
  return { rows: verdict.rows, ignored: headers.filter((h) => !names.has(h)) }
}
