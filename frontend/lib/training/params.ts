// 엔진이 준 설정 칸(TrainParam) → 화면 칸 정의 · 글자 → 값. 순수 모듈.
import type { TrainParam } from "@/lib/de/client"

import { paramName } from "./korean-names"

export type ParamField = {
  name: string
  kind: "int" | "float" | "choice"
  min: number | null
  max: number | null
  choices: string[]
  defaultText: string
}

export type ParamParsed = { ok: true; value: number | string } | { ok: false; message: string }

export function paramFields(params: TrainParam[]): ParamField[] {
  return params.map((p) => ({
    name: p.name,
    kind: p.type,
    min: p.minimum ?? null,
    max: p.maximum ?? null,
    choices: p.choices ?? [],
    defaultText: String(p.default),
  }))
}

export function defaultParamTexts(fields: ParamField[]): Record<string, string> {
  return Object.fromEntries(fields.map((f) => [f.name, f.defaultText]))
}

// 칸 글자를 엄격히 숫자로. 비었거나 숫자가 아니면 null.
export function toNumber(text: string): number | null {
  const t = text.trim()
  if (t === "") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function rangeText(f: ParamField): string {
  if (f.min !== null && f.max !== null) return `${f.min} 이상 ${f.max} 이하`
  if (f.min !== null) return `${f.min} 이상`
  if (f.max !== null) return `${f.max} 이하`
  return ""
}

// algorithm 을 주면 오류 글 머리가 한글 이름, 안 주면 엔진 칸 이름.
export function parseParam(f: ParamField, text: string, algorithm?: string): ParamParsed {
  const head = algorithm === undefined ? f.name : paramName(algorithm, f.name).label
  if (f.kind === "choice") {
    if (f.choices.includes(text)) return { ok: true, value: text }
    return { ok: false, message: `${head}: 고를 수 있는 값은 ${f.choices.join(" · ")} 입니다.` }
  }
  const n = toNumber(text)
  if (n === null) return { ok: false, message: `${head}: 숫자로 적으세요.` }
  if (f.kind === "int" && !Number.isInteger(n)) return { ok: false, message: `${head}: 정수로 적으세요.` }
  if ((f.min !== null && n < f.min) || (f.max !== null && n > f.max)) {
    return { ok: false, message: `${head}: ${rangeText(f)} 이어야 합니다.` }
  }
  return { ok: true, value: n }
}
