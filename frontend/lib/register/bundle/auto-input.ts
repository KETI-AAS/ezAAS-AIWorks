// 기준 입력을 학습 데이터셋 파일(CSV)의 앞 줄에서 채운다(카드 0237 조각 B-①). React 없음.
// 열 이름 · 순서는 데이터셋 그대로이고 타깃 열만 뺀다. 줄 수는 사람이 고르지 않는다 — 기준 답을 올리면 그 줄 수, 그 전에는 1줄.
// 만든 표는 올린 기준 입력 csv 와 똑같은 규칙(bundle/reference)을 지난다.
import { isSemicolonCsv, parseCsv } from "@/lib/inference/csv"
import type { ReferenceRead } from "@/lib/register/bundle/reference"

export const AUTO_ROWS_MAX = 100
/** 파일 앞에서 이만큼만 읽는다 — 큰 데이터셋 전체를 메모리에 올리지 않는다. */
export const AUTO_READ_BYTES = 1_000_000

// 못 읽은 까닭마다 다른 글. 분류 값 읽기(pcb-defaults)도 같은 까닭이면 같은 글을 쓴다.
export const AUTO_NOT_CSV = "데이터셋 표가 아니에요. CSV · 엑셀(xlsx)이 아니라 읽지 못했어요. CSV 나 엑셀(xlsx) 파일로 바꿔 올려 주세요."
export const DATASET_EMPTY = "빈 파일이에요. 열 이름 줄과 자료 줄이 든 파일을 올려 주세요."
export const DATASET_SEMICOLON = "열을 「;」 로 나눈 파일이에요. 열 나누는 글자를 쉼표(,)로 바꿔 저장해 올려 주세요."
export const DATASET_HEADER_ONLY = "열 이름 줄만 있고 자료 줄이 없어요. 열 이름 줄과 값 줄이 모두 있어야 해요."
export const DATASET_NOT_UTF8 = "데이터셋 파일이 UTF-8 로 저장되지 않아 읽지 못했어요. 엑셀에서 「CSV UTF-8」 로 다시 저장해 올려 주세요."
export const AUTO_BAD_NAMES = "데이터셋 첫 줄에 비었거나 겹치는 열 이름이 있어요. 열 이름을 고쳐 다시 올려 주세요."
export const AUTO_BAD_ROWS = "데이터셋에 칸 수가 열 이름 수와 다른 줄이 있어요. 그 줄을 고쳐 다시 올려 주세요."
export const AUTO_ONLY_TARGET = "데이터셋에 맞히는 열만 있고 모델 입력으로 쓸 열이 없어요."

export type DatasetHead =
  | { ok: true; columns: string[]; rows: string[][]; targetFound: boolean }
  | { ok: false; reason: string }

const fail = (reason: string): DatasetHead => ({ ok: false, reason })

/** 표로 읽기 전에 아는 까닭. 앞 줄 읽기와 분류 값 읽기(pcb-defaults)가 함께 쓴다. 괜찮으면 null. */
export function fileFault(file: Blob & { name: string }): string | null {
  if (file.size === 0) return DATASET_EMPTY
  return file.name.toLowerCase().endsWith(".csv") ? null : AUTO_NOT_CSV
}

/** 풀어 읽은 CSV 글의 까닭(파일 전체를 읽었거나 앞부분에 줄이 있을 때). 괜찮으면 null. */
export function textFault(text: string, rows: number, cut: boolean): string | null {
  if (!cut && text.trim() === "") return DATASET_EMPTY
  if (isSemicolonCsv(text)) return DATASET_SEMICOLON
  return rows === 0 ? DATASET_HEADER_ONLY : null
}

/**
 * 한글 CSV(CP949)는 UTF-8 로 바꾼 파일을 돌려준다 — 머리 읽기 · 값 읽기 · 묶음 · 올리기가 같은 파일을 쓰게.
 * UTF-8 이거나, 둘 다 아니거나, max 를 넘어 다 바꿀 수 없으면 고른 파일 그대로다(그때는 읽는 쪽이 까닭을 말한다).
 */
export async function asUtf8Csv(file: File, max: number): Promise<File> {
  try {
    const bytes = await file.slice(0, max).arrayBuffer()
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: file.size > max })
      return file
    } catch {
      if (file.size > max) return file // 앞부분만 바꾼 파일을 올리면 자료가 잘린다
      return new File([new TextDecoder("euc-kr", { fatal: true }).decode(bytes)], file.name, { type: "text/csv" })
    }
  } catch {
    return file
  }
}

export async function readDatasetHead(file: Blob & { name: string }, target: string): Promise<DatasetHead> {
  const wrong = fileFault(file)
  if (wrong) return fail(wrong)
  const cut = file.size > AUTO_READ_BYTES
  let text: string
  try {
    // stream: 잘린 자리의 덜 끝난 글자는 오류로 보지 않는다
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.slice(0, AUTO_READ_BYTES).arrayBuffer(), { stream: cut })
  } catch {
    return fail(DATASET_NOT_UTF8)
  }
  if (cut) text = text.slice(0, text.lastIndexOf("\n") + 1) // 잘린 마지막 줄은 버린다
  const { headers, rows } = parseCsv(text)
  const head = rows.slice(0, AUTO_ROWS_MAX)
  const bad = textFault(text, head.length, cut)
  if (bad || headers.length === 0) return fail(bad ?? DATASET_HEADER_ONLY)
  if (headers.some((h, i) => h === "" || headers.indexOf(h) !== i)) return fail(AUTO_BAD_NAMES)
  if (head.some((r) => r.length !== headers.length)) return fail(AUTO_BAD_ROWS)
  const keep = headers.flatMap((h, i) => (h === target.trim() ? [] : [i]))
  if (keep.length === 0) return fail(AUTO_ONLY_TARGET)
  return { ok: true, columns: keep.map((i) => headers[i]), rows: head.map((r) => keep.map((i) => r[i])), targetFound: keep.length < headers.length }
}

/** 칸 자리 → 고친 글. */
export type Edits = Readonly<Record<string, string>>
export const cellKey = (row: number, column: number) => `${row}:${column}`

export type AutoTable = { columns: string[]; rows: string[][]; edited: number; targetFound: boolean }

/** 읽은 앞 줄 + 고친 칸 → 화면의 표. answerRows 가 없으면 1줄. */
export function autoTable(head: Extract<DatasetHead, { ok: true }>, answerRows: number | null, edits: Edits): AutoTable {
  const wanted = Math.min(Math.max(answerRows ?? 1, 1), AUTO_ROWS_MAX)
  let edited = 0
  const rows = head.rows.slice(0, wanted).map((cells, r) =>
    cells.map((value, c) => {
      const next = edits[cellKey(r, c)]
      if (next === undefined || next === value) return value
      edited++
      return next
    }),
  )
  return { columns: head.columns, rows, edited, targetFound: head.targetFound }
}

/** 표 → 올린 csv 를 읽은 것과 같은 꼴. 글로 썼다가 다시 읽지 않는다(빈 값 한 칸짜리 줄이 빈 줄로 버려지지 않게). */
export const tableRead = (t: Pick<AutoTable, "columns" | "rows">): ReferenceRead => ({ ok: true, file: { kind: "csv", columns: t.columns, cells: t.rows } })
