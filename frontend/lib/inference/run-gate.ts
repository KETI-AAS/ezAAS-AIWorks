// 추론 작업대의 실행 전 계산: 걸음 · 실행 꺼짐 까닭 · 보낼 길 · 입력 완료 셈. 순수 함수, React 없음.
// 값 길(보내는 값 · 검사)은 여기서 바꾸지 않는다 — 작업대가 하던 계산을 그대로 옮긴 것이다.
import { blockedMessage, fileVerdict, formatBytes, sizeVerdict, type CheckResult, type InputLimits, type SizeVerdict } from "./checks"
import { isFileField, isValueField, type InputField } from "./contract"
import { checkFileFormat, filePlan, type FilePlan } from "./file-input"
import type { Phase } from "./run-machine"
import { jsonToRows, parseJsonRows, rowsToJsonText, type TextRow } from "./row-text"
import { tableFilePlan, type TableFilePlan } from "./table-file"
import { csvMissingReason } from "./workbench-text"

export type InputTab = "table" | "csv" | "json"
export type StepNo = 1 | 2 | 3

export type SwitchEffect = { jsonText?: string; rows?: TextRow[] }

// 탭을 오갈 때 옮길 것. 표 · CSV → JSON 은 줄을 글로, JSON → 표 · CSV 는 글을 줄로(글을 읽을 수 없으면 줄은 그대로).
// CSV 탭에서 읽은 줄은 표와 같은 줄이라 표 ↔ CSV 사이는 옮길 것이 없다.
export function switchEffect(inputs: InputField[], from: InputTab, to: InputTab, rows: TextRow[], jsonText: string): SwitchEffect {
  if (to === "json" && from !== "json") return { jsonText: rowsToJsonText(inputs, rows) }
  if (to !== "json" && from === "json") {
    const back = jsonToRows(inputs, jsonText)
    return back ? { rows: back } : {}
  }
  return {}
}

// 실행 단계로 센 걸음. 결과를 접었으면(다시 실행) 결과가 있어도 걸음 1 이다.
export function stepOf(phase: Phase, folded: boolean): StepNo {
  if (phase === "uploading" || phase === "sending" || phase === "waiting" || phase === "job") return 2
  if (phase === "done") return folded ? 1 : 3
  return 1
}

// CSV 로 읽은 파일의 머리 판정(위로 올라온 것 가운데 계산에 쓰는 칸).
export type CsvGateInfo = { file: { size: number }; missingRequired: string[]; extraColumns: string[] }

export type GateArgs = {
  connected: boolean
  tab: InputTab
  inputs: InputField[]
  limits: InputLimits
  rows: TextRow[]
  files: Record<string, File | null>
  csv: CsvGateInfo | null
  checkErrorCount: number
  // 보내는 값의 글자 바이트 수(탭에 따라 JSON 글 또는 검사한 줄).
  hintBytes: number
}

export type Gate = {
  hasFile: boolean
  plan: FilePlan
  chosen: File | null
  fileCheck: SizeVerdict | null
  verdict: SizeVerdict
  tablePlan: TableFilePlan | null
  fileJob: boolean
  reason: string | null
}

type Verdicts = { formatBad: boolean; fileTooLarge: number | null; tableBlocked: number | null; tooLarge: number | null }

const blockedLimit = (v: SizeVerdict | TableFilePlan | null): number | null => (v && v.route === "blocked" ? v.limit : null)

function verdictsOf(g: Omit<Gate, "reason">): Verdicts {
  return {
    formatBad: g.plan.kind === "single" && g.chosen !== null && !checkFileFormat(g.plan.field, g.chosen).ok,
    fileTooLarge: blockedLimit(g.fileCheck),
    tableBlocked: blockedLimit(g.tablePlan),
    tooLarge: !g.hasFile && !g.fileJob ? blockedLimit(g.verdict) : null,
  }
}

// 직접 입력에서 아직 비어 있는 필수 칸 수(v1 규칙: 필수 칸이 줄마다 다 차야 실행). 칸을 쌓은 모델은 한 건만 받아 첫 줄만 센다.
// 값 검사(형이 틀림 등)는 여기서 하지 않는다 — 비어 있는지만 본다.
export function remainingRequired(inputs: InputField[], rows: TextRow[]): number {
  const need = inputs.filter((f) => f.required && !isFileField(f))
  const counted = inputs.every(isValueField) ? rows : rows.slice(0, 1)
  return counted.reduce((n, r) => n + need.filter((f) => (r[f.name] ?? "").trim() === "").length, 0)
}

// 실행 단추를 끄는 까닭 한 줄. 순서가 곧 우선순위다(위에서부터 처음 맞는 것).
function disabledReason(a: GateArgs, g: Omit<Gate, "reason">): string | null {
  const v = verdictsOf(g)
  const csvMissing = a.tab !== "json" && a.csv && !g.hasFile ? csvMissingReason(a.csv.missingRequired) : null
  const filledOthers = g.plan.kind === "single" ? g.plan.others.filter((n) => (a.rows[0]?.[n] ?? "").trim() !== "") : []
  if (!a.connected) return "AI 엔진에 연결되지 않은 모델입니다."
  if (g.plan.kind === "blocked") return g.plan.reason
  if (csvMissing) return csvMissing
  const left = a.tab === "table" && g.plan.kind === "none" ? remainingRequired(a.inputs, a.rows) : 0
  if (left > 0) return `입력 칸을 모두 채우면 추론할 수 있습니다 — 남은 칸 ${left}`
  if (filledOthers.length > 0) return `AI 엔진은 지금 파일 하나만 받아서 ${filledOthers.join(", ")} 값은 보낼 수 없습니다. 비워 주세요.`
  if (v.formatBad) return "고른 파일의 형식이 맞지 않아 실행할 수 없습니다."
  if (v.fileTooLarge !== null && g.chosen) return `고른 파일이 ${formatBytes(g.chosen.size)} 로 큰 추론 상한 ${formatBytes(v.fileTooLarge)} 을 넘어 보낼 수 없습니다.`
  if (v.tableBlocked !== null && a.csv) return `고른 파일이 ${formatBytes(a.csv.file.size)} 로 큰 추론 상한 ${formatBytes(v.tableBlocked)} 을 넘어 보낼 수 없습니다.`
  if (v.tooLarge !== null) return blockedMessage(a.hintBytes, v.tooLarge)
  return null
}

export function gateOf(a: GateArgs): Gate {
  const hasFile = a.inputs.some(isFileField)
  const plan = filePlan(a.inputs)
  const chosen = plan.kind === "single" ? (a.files[plan.field.name] ?? null) : null
  const fileCheck = chosen ? fileVerdict(chosen.size, a.limits) : null
  const verdict = sizeVerdict(a.hintBytes, a.limits)
  // 표 CSV 가 상한 안의 큰 파일이면 파일 그대로 넣는다. 그때 줄 JSON 크기는 보내는 값이 아니다.
  const tablePlan =
    a.tab !== "json" && a.csv && !hasFile
      ? tableFilePlan({
          fileBytes: a.csv.file.size,
          missingRequired: a.csv.missingRequired,
          extraColumns: a.csv.extraColumns,
          errorCount: a.checkErrorCount,
          limits: a.limits,
        })
      : null
  const base = { hasFile, plan, chosen, fileCheck, verdict, tablePlan, fileJob: tablePlan?.route === "file-job" }
  return { ...base, reason: disabledReason(a, base) }
}

// ── 보내기 ──

export type RunDecision =
  | { kind: "blocked" } // 까닭이 있거나 실행 중 — 아무것도 하지 않는다(눌렀다고 표시하지도 않는다)
  | { kind: "none" } // 눌렀지만 보낼 것이 없다(파일을 안 골랐다 · 검사 오류)
  | { kind: "file"; file: File; rows: Record<string, unknown>[] }
  | { kind: "json-error"; message: string }
  | { kind: "rows"; rows: Record<string, unknown>[]; outOfRange?: number[]; answers?: { column: string; values: unknown[] } | null }
  | { kind: "table-file"; file: File; rows: Record<string, unknown>[]; outOfRange: number[]; answers?: { column: string; values: unknown[] } | null }

type CsvSend = (CsvGateInfo & { file: File; answers?: { column: string; values: unknown[] } | null }) | null

export type DecideArgs = {
  gate: Gate
  busy: boolean
  tab: InputTab
  jsonText: string
  csv: CsvSend
  checked: Pick<CheckResult, "rows" | "errors" | "notices">
}

const outOfRangeOf = (checked: DecideArgs["checked"]) => [...new Set(checked.notices.map((n) => n.row))]

export function decideRun(a: DecideArgs): RunDecision {
  const { gate, checked } = a
  if (gate.reason || a.busy) return { kind: "blocked" }
  if (gate.plan.kind === "single") {
    return gate.chosen ? { kind: "file", file: gate.chosen, rows: [{ [gate.plan.field.name]: gate.chosen.name }] } : { kind: "none" }
  }
  if (a.tab === "json") {
    const p = parseJsonRows(a.jsonText)
    return p.ok ? { kind: "rows", rows: p.rows } : { kind: "json-error", message: p.message }
  }
  const answers = a.csv?.answers ?? null
  // 파일 결과 표도 줄 길과 같이 학습 범위 밖 줄을 표시한다(앞 줄 표 · CSV 가 같은 번호를 쓴다).
  if (gate.fileJob && a.csv) return { kind: "table-file", file: a.csv.file, rows: checked.rows, outOfRange: outOfRangeOf(checked), answers }
  if (checked.errors.length > 0) return { kind: "none" }
  return { kind: "rows", rows: checked.rows, outOfRange: outOfRangeOf(checked), answers }
}

// ── 입력 완료 ──

export type InputProgress = { kind: "cells"; done: number; total: number; percent: number } | { kind: "lines"; lines: number | null }

export type ProgressArgs = {
  tab: InputTab
  inputs: InputField[]
  rows: TextRow[]
  files: Record<string, File | null>
  csvLoaded: boolean
  // JSON 글을 읽어 센 줄 수. 읽을 수 없으면 null.
  jsonRows: number | null
}

const percentOf = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100))

// 직접 입력은 채운 칸 수 / (줄 수 × 칸 수), 파일 모델은 고른 파일 수 / 파일 칸 수. CSV · JSON 은 읽은 줄 수.
export function inputProgress(a: ProgressArgs): InputProgress {
  const fileFields = a.inputs.filter(isFileField)
  if (fileFields.length > 0) {
    const done = fileFields.filter((f) => a.files[f.name]).length
    return { kind: "cells", done, total: fileFields.length, percent: percentOf(done, fileFields.length) }
  }
  if (a.tab === "json") return { kind: "lines", lines: a.jsonRows }
  if (a.tab === "csv") return { kind: "lines", lines: a.csvLoaded ? a.rows.length : 0 }
  const values = a.inputs.filter(isValueField)
  // 파일 칸이나 모르는 타입이 섞인 모델은 한 건만 받는다(칸을 쌓은 화면).
  const rows = a.inputs.every(isValueField) ? a.rows : a.rows.slice(0, 1)
  const done = rows.reduce((n, r) => n + values.filter((f) => (r[f.name] ?? "").trim() !== "").length, 0)
  const total = rows.length * values.length
  return { kind: "cells", done, total, percent: percentOf(done, total) }
}

// ── 크기 안내 글 ──

export type SizeHintArgs = {
  // 「표 입력」 · 「입력」
  label: string
  rows: number
  bytes: number
  gate: Gate
  csvBytes: number | null
  // 모델이 켜져 있으면 바로 결과가 나온다
  serving: boolean
}

const onlineWord = (on: boolean) => (on ? "→ 바로 결과가 나옵니다" : "→ 모델을 켠 뒤 결과가 나옵니다")

// 입력 아래 크기 안내 한 줄. 어느 길로 갈지는 엔진이 정하고, 화면은 상한을 알 때만 보내기 전에 막는다.
export function sizeHintText(a: SizeHintArgs): string {
  const { gate } = a
  const extra = gate.tablePlan?.route === "rows" && gate.tablePlan.reason ? ` ${gate.tablePlan.reason}` : ""
  if (gate.fileJob && a.csvBytes !== null) return `${a.label} ${a.rows}줄 · ${formatBytes(a.csvBytes)} → 파일 그대로 큰 추론으로 넣습니다${extra}`
  const v = gate.verdict
  const way =
    v.route === "blocked" ? `→ 너무 큽니다(상한 ${formatBytes(v.limit)}). 보내지 않습니다` : v.route === "online" ? onlineWord(a.serving) : "→ 큰 추론으로 넘어갑니다"
  return `${a.label} ${a.rows}줄 · ${formatBytes(a.bytes)} ${way}${extra}`
}

// 고른 파일의 크기 안내. 상한을 모르거나 넘으면(넘는 것은 꺼짐 까닭이 말한다) null.
export function fileHintText(chosen: { size: number } | null, check: SizeVerdict | null, serving: boolean): string | null {
  if (!chosen || !check || check.route === "blocked") return null
  return `파일 ${formatBytes(chosen.size)} ${check.route === "online" ? onlineWord(serving) : "→ 큰 추론으로 넘어갑니다"}`
}
