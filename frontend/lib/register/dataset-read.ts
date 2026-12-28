// ① 데이터셋 단계의 「읽은 결과」: 올린 데이터셋 파일을 읽은 것(행 수 · 열 수)과 AAS 가 말한 입력 · 맞히는 열을 맞댄 결과. React · fetch 없음.
// 읽기는 draft.readFiles 가 이미 한 것(앞부분 · 맞히는 열 값)을 받아 쓴다 — 여기서 파일을 다시 읽지 않는다. 입력 열 맞대기는 input-truth(② 추론 정보의 입력 맞대기와 같은 규칙)를 그대로 부른다.
import { AUTO_ROWS_MAX } from "@/lib/register/bundle/auto-input"
import type { DatasetHead } from "@/lib/register/bundle/auto-input"
import type { AasFacts, FileReads } from "@/lib/register/draft"
import { truthOfFacts } from "@/lib/register/input-truth"
import { LABEL_READ_BYTES } from "@/lib/register/pcb-defaults"
import type { FileFieldState } from "@/lib/register/step2-choice"

export type ReadLine = { tone: "ok" | "warn" | "info"; text: string }

/** 열 맞대기 표 한 줄: 열 이름 · AAS 에서 맡은 일 · 데이터셋에 있나. */
export type ColumnRow = { name: string; role: "input" | "target" | "extra" | "data"; found: boolean }

/** 표 위 한 줄 판정. fail 이면 ① 단계가 오류가 되고 등록으로 넘어가지 못한다(checkDraft 가 datasetMismatch 로 같은 판정을 쓴다). */
export type ReadVerdict = { tone: "ok" | "fail" | "info"; title: string; todo: string | null }

export type DatasetReadView =
  | { state: "reading" }
  | { state: "unreadable"; reason: string; /** 칸 상태가 오류일 때만 빨갛게(올린 길이 표를 읽어야 하는 길일 때) */ severe: boolean }
  | {
      state: "read"
      /** 행 수(읽은 범위를 함께 적는다) */
      rows: string
      columns: string
      /** 열 이름들(앞 몇 개만) */
      columnNames: string
      /** AAS 가 말한 입력 열이 몇 개 있고 몇 개 없나 */
      inputs: string
      /** 맞히는 열(출력, AAS TargetVariable)이 있나 */
      target: string
      /** AAS 입력에 없는 열을 기준 입력 · 추론 입력에서 뺐나(kept 가 왔을 때). 표의 「적혀 있지 않음」 줄 글이 이것을 따른다 */
      extraLeftOut: boolean
      /** 어긋난 것 · 할 일 · 괜찮다는 말 */
      lines: ReadLine[]
      /** 12-23 사람: 글 대신 표로 — 열마다 AAS · 데이터셋 */
      table: ColumnRow[]
      verdict: ReadVerdict
      /** 막지 않는 알림(없는 입력 열의 이름 · 자료 줄이 적음) */
      notes?: string[]
    }

type Columns = { target: string; all: string[]; aasInputs: string[] | null; gone: string[]; targetMissing: boolean }

function columnsOf(head: Extract<DatasetHead, { ok: true }>, facts: AasFacts): Columns {
  const target = facts.prefill.outputTarget.value.trim()
  const all = head.targetFound && target ? [...head.columns, target] : head.columns
  const have = new Set(all)
  const truth = truthOfFacts(facts, null, all)
  const aasInputs = truth.basis === "aas" ? truth.items.map((i) => i.name) : null
  return { target, all, aasInputs, gone: aasInputs ? aasInputs.filter((n) => !have.has(n)) : [], targetMissing: !!target && !have.has(target) }
}

/** 데이터셋이 AAS 와 어긋나 등록을 막아야 하면 그 까닭 한 줄, 아니면 null. AAS 입력 열이 빠졌거나 맞히는 열이 없을 때. */
export function datasetMismatch(head: DatasetHead | null, facts: AasFacts): string | null {
  if (!head?.ok) return null
  const c = columnsOf(head, facts)
  const parts = [...(c.gone.length ? [`AAS 입력 열 ${c.gone.length}개`] : []), ...(c.targetMissing ? [`맞히는 열 〈${c.target}〉`] : [])]
  return parts.length ? `데이터셋에 ${parts.join(" · ")}이 없어요. AAS 와 같은 열의 데이터셋(CSV · 엑셀)을 올려 주세요.` : null
}

const SHOWN = 6
const shown = (names: readonly string[]) => (names.length > SHOWN ? `${names.slice(0, SHOWN).join(" · ")} 외 ${names.length - SHOWN}개` : names.join(" · "))

/** 데이터셋 파일을 아직 안 올렸으면 null. */
export const NOT_TABLE_INFO = "이 파일은 표(CSV · 엑셀 xlsx)가 아니라 행 · 열을 읽지 못했어요. 모델 파일 하나로 올릴 때는 기준 입력을 만들 표가 필요하고, 묶음(zip)으로 올릴 때는 필요 없어요."

/**
 * state: 데이터셋 칸의 상태(checkDraft). 오류일 때만 읽지 못한 것을 빨간 안내로 말한다 — 아직 모델 파일이 없거나 묶음 길이면 CSV 가 꼭 필요한지 모르므로 참고로만.
 * kept: 기준 입력을 AAS 입력 열만으로 줄였을 때 남긴 열(checkDraft 의 autoInput.narrowed). 있으면 AAS 입력에 없는 열은 기준 입력 · 추론 입력에 넣지 않는다고 사실대로 말한다.
 */
export function datasetReadView(file: (Blob & { name: string }) | null, reads: FileReads, facts: AasFacts, state?: FileFieldState, kept?: readonly string[] | null): DatasetReadView | null {
  if (!file) return null
  if (reads.of.dataset !== file) return { state: "reading" }
  const head = reads.head
  if (!head) return { state: "reading" }
  if (!head.ok) {
    const severe = state?.kind === "error"
    return { state: "unreadable", reason: severe ? head.reason : NOT_TABLE_INFO, severe }
  }

  const target = facts.prefill.outputTarget.value.trim()
  const all = head.targetFound && target ? [...head.columns, target] : head.columns
  const have = new Set(all)

  const labels = reads.labels
  const rows =
    labels?.ok === true
      ? file.size > LABEL_READ_BYTES
        ? `앞쪽 ${labels.rows}행(파일이 커서 앞부분만 읽었어요)`
        : `${labels.rows}행`
      : `앞쪽 ${head.rows.length}행을 읽었어요${head.rows.length >= AUTO_ROWS_MAX ? `(최대 ${AUTO_ROWS_MAX}행까지만 읽어요)` : ""}`

  const lines: ReadLine[] = []
  const truth = truthOfFacts(facts, null, all)

  let inputs: string
  if (truth.basis === "aas") {
    const names = truth.items.map((i) => i.name)
    const there = names.filter((n) => have.has(n))
    const gone = names.filter((n) => !have.has(n))
    inputs = `AAS 입력 ${names.length}개 중 ${there.length}개 있어요${gone.length ? `, ${gone.length}개 없어요` : ""}`
    if (gone.length) lines.push({ tone: "warn", text: `데이터셋에 없는 AAS 입력 열: ${shown(gone)}. 할 일: AAS 와 같은 열 이름의 데이터셋 파일인지 확인하고 다시 올려 주세요.` })
    const extra = all.filter((c) => c !== target && !(kept ?? names).includes(c))
    if (extra.length && kept) lines.push({ tone: "info", text: `AAS 입력에 없는 열 ${extra.length}개(${shown(extra)})는 기준 입력 · 추론 입력에 넣지 않아요.` })
    else if (extra.length) lines.push({ tone: "warn", text: `AAS 입력에 없는 열 ${extra.length}개(${shown(extra)})도 기준 입력에 함께 들어가요. AAS 와 같은 열만 있는 데이터셋인지 확인해 주세요.` })
  } else {
    inputs = "AAS 에 입력 정의가 없어 맞댈 수 없어요"
    lines.push({ tone: "info", text: `AAS 에 입력 정의가 없어 맞댈 수 없어요. 맞히는 열을 뺀 데이터셋 열 ${all.filter((c) => c !== target).length}개를 입력으로 써요.` })
  }

  let targetText: string
  if (!target) {
    targetText = "AAS 에 적혀 있지 않아요"
    lines.push({ tone: "warn", text: "AAS 에 맞히는 열(TargetVariable)이 적혀 있지 않아 출력 열을 정할 수 없어요." })
  } else if (have.has(target)) {
    targetText = `〈${target}〉 열이 있어요`
  } else {
    targetText = `〈${target}〉 열이 없어요`
    lines.push({ tone: "warn", text: `AAS 가 말한 맞히는 열 〈${target}〉이 데이터셋에 없어요(열 이름: ${shown(all)}). 할 일: AAS 와 같은 데이터셋 파일을 올려 주세요.` })
  }

  if (lines.every((l) => l.tone === "info") && truth.basis === "aas" && target && have.has(target)) {
    lines.unshift({ tone: "ok", text: "AAS 가 말한 입력 열과 맞히는 열이 모두 있어요." })
  }
  const c = columnsOf(head, facts)
  const table: ColumnRow[] = c.aasInputs
    ? [...c.aasInputs.map((name) => ({ name, role: "input" as const, found: have.has(name) })), ...(target ? [{ name: target, role: "target" as const, found: have.has(target) }] : []), ...all.filter((n) => n !== target && !c.aasInputs!.includes(n)).map((name) => ({ name, role: "extra" as const, found: true }))]
    : [...all.filter((n) => n !== target).map((name) => ({ name, role: "data" as const, found: true })), ...(target ? [{ name: target, role: "target" as const, found: have.has(target) }] : [])]
  const lacking = table.filter((r) => !r.found).length
  const verdict: ReadVerdict = datasetMismatch(head, facts)
    ? { tone: "fail", title: `AAS 와 맞지 않는 열이 ${lacking}개 있어요`, todo: "AAS 와 같은 열의 데이터셋(CSV · 엑셀)을 다시 올려 주세요." }
    : c.aasInputs && target
      ? { tone: "ok", title: "AAS 와 열이 맞아요", todo: null }
      : { tone: "info", title: "AAS 에 정의가 없는 칸은 맞대지 못했어요", todo: null }
  return { state: "read", rows, columns: `${all.length}개`, columnNames: shown(all), inputs, target: targetText, extraLeftOut: !!kept, lines, table, verdict }
}
