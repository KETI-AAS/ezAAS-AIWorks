// 데이터셋 파일의 열 가운데 무엇을 모델 입력으로 쓸지 고른다. React 없음.
// 예전에는 맞히는 열만 빼고 나머지를 모두 입력으로 넣어서, 학습 원본(날짜 · 로트 번호 같은 글 칸 포함)을 고르면
// 「글 칸 N개 — 이 길은 숫자 칸만 받습니다」 로 등록이 막혔다. 이제 화면이 열마다 고르게 하고, 처음 값은 아래 규칙으로 정한다.
//   1) AAS 모델 명판 Inputs 에 이름이 있는 열 가운데 숫자 열
//   2) 1) 이 하나도 없으면 숫자 열 전부
// 글 열은 고를 수 없다(만든 실행 코드가 숫자만 받는다). 맞히는 열은 목록에 넣지 않는다(readDatasetHead 가 이미 뺀다).
import type { DatasetHead } from "@/lib/register/bundle/auto-input"
import { referenceRows } from "@/lib/register/bundle/reference"

type Head = Extract<DatasetHead, { ok: true }>

export type ColumnChoice = {
  name: string
  /** 앞 줄 값이 모두 숫자(빈 값 · true · false 포함)인가 */
  numeric: boolean
  /** AAS 모델 명판 Inputs 에 같은 이름이 있는가 */
  inAas: boolean
  /** 첫 줄 값(보여 주기용) */
  sample: string
}

/** 앞 줄을 읽은 결과 → 열마다 고를 수 있는지와 AAS 에 있는지. 순서는 파일 그대로. */
export function columnChoices(head: Head, aasInputs: readonly string[]): ColumnChoice[] {
  const rows = referenceRows({ kind: "csv", columns: head.columns, cells: head.rows })
  const known = new Set(aasInputs.map(normal))
  return head.columns.map((name, i) => ({
    name,
    numeric: rows.every((row) => row[name] === null || typeof row[name] === "number" || typeof row[name] === "boolean"),
    inAas: known.has(normal(name)),
    sample: head.rows[0]?.[i] ?? "",
  }))
}

/** 처음 고른 열: AAS 에 있는 숫자 열, 없으면 숫자 열 전부. */
export function defaultPick(choices: readonly ColumnChoice[]): string[] {
  const numeric = choices.filter((c) => c.numeric)
  const fromAas = numeric.filter((c) => c.inAas)
  return (fromAas.length > 0 ? fromAas : numeric).map((c) => c.name)
}

/** 고른 열만 남긴 앞 줄(열 순서는 파일 그대로). 하나도 안 남으면 null. */
export function pickHead(head: Head, picked: readonly string[]): Head | null {
  const want = new Set(picked)
  const keep = head.columns.flatMap((c, i) => (want.has(c) ? [i] : []))
  if (keep.length === 0) return null
  return { ...head, columns: keep.map((i) => head.columns[i]), rows: head.rows.map((r) => keep.map((i) => r[i])) }
}

/** 고른 열과 AAS Inputs 가 어긋난 곳. 막지는 않고 알리기만 한다. */
export function pickNotes(choices: readonly ColumnChoice[], picked: readonly string[], aasInputs: readonly string[]): string[] {
  const notes: string[] = []
  const pickedSet = new Set(picked.map(normal))
  const missing = aasInputs.filter((n) => !choices.some((c) => normal(c.name) === normal(n)))
  if (missing.length) notes.push(`AAS 입력 중 파일에 없는 열: ${missing.join(", ")}`)
  const extra = choices.filter((c) => pickedSet.has(normal(c.name)) && !c.inAas && aasInputs.length > 0).map((c) => c.name)
  if (extra.length) notes.push(`AAS 입력에 없는 열을 골랐습니다: ${extra.join(", ")}`)
  return notes
}

const normal = (s: string) => s.trim().toLowerCase()

type El = { idShort?: unknown; modelType?: unknown; value?: unknown }

/**
 * AAS 에서 모델 입력 이름을 모은다. 두 꼴을 읽는다.
 *  · AI 모델 명판(IDTA 02058) Inputs/DimensionN 의 Information(또는 Name) — "CU: 구리 …" 처럼 콜론 앞이 이름
 *  · InferenceInterface Inputs 목록의 name 항목
 * 못 찾으면 빈 배열(그때 화면은 숫자 열 전부를 처음 값으로 둔다).
 */
export function aasInputNames(env: unknown): string[] {
  const names: string[] = []
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== "object") return
    const el = node as El
    if (el.idShort === "Inputs" && Array.isArray(el.value)) {
      for (const child of el.value as El[]) {
        const name = nameOfInput(child)
        if (name && !names.includes(name)) names.push(name)
      }
      return
    }
    for (const v of Object.values(node)) if (v && typeof v === "object") visit(v)
  }
  visit((env as { submodels?: unknown } | null)?.submodels ?? env)
  return names
}

function nameOfInput(child: El): string | null {
  if (!Array.isArray(child.value)) return null
  const parts = child.value as El[]
  const pick = (key: string) => parts.find((p) => typeof p.idShort === "string" && p.idShort.toLowerCase() === key)
  const raw = textOf(pick("name")?.value) ?? textOf(pick("information")?.value)
  if (!raw) return null
  const name = raw.split(":")[0].trim()
  return name || null
}

function textOf(v: unknown): string | null {
  if (typeof v === "string") return v
  if (Array.isArray(v)) {
    const first = v.find((t) => t && typeof t === "object" && typeof (t as { text?: unknown }).text === "string") as { text: string } | undefined
    return first?.text ?? null
  }
  return null
}
