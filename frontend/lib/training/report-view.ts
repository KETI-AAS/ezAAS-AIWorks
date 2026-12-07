// 엔진 보고 몸통 → 화면 줄. 순수 모듈(React · fetch · fs 를 모른다).
import { taskWord, trainRecordWord } from "@/lib/register/code-words"

import { ALGORITHM_NAMES, METRIC_NAME_TABLE, PROBLEM_NAMES } from "./korean-names"
import type { ReportRecord, TrainRunReport } from "./report-body"
import { fieldPath, fieldsOf, GROUP_LABELS, GROUP_ORDER, type ReportGroup } from "./report-fields"

export const NO_RECORD = "기록 없음"
export const MISSING_KEY = "기록 없음"
export const UNLISTED_LABEL = "목록에 없는 칸"

export type ReportRow = { no: number | null; label: string; path: string; text: string; empty: boolean; missing: boolean }
export type ReportColumn = { no: number | null; label: string; path: string }

export type RowsGroupView = { kind: "rows"; group: ReportGroup; groupLabel: string; rows: ReportRow[] }
export type TableGroupView = {
  kind: "table"
  group: "events"
  groupLabel: string
  columns: ReportColumn[]
  lines: string[][]
}
export type ReportGroupView = RowsGroupView | TableGroupView

// 값 → 글. 숫자는 자르지 않는다(지표 반올림 금지). 빈 객체는 엔진이 적은 값이라 그대로 보인다.
export function valueText(v: unknown): { text: string; empty: boolean } {
  if (v === null || v === undefined) return { text: NO_RECORD, empty: true }
  if (typeof v === "string") return { text: v, empty: false }
  if (typeof v === "number") return { text: String(v), empty: false }
  if (typeof v === "boolean") return { text: v ? "예" : "아니오", empty: false }
  return { text: JSON.stringify(v, null, 2), empty: false }
}

// 엔진 값(학습 방법 · 문제 종류 · 지표 · 상태 · 까닭 …)은 화면 낱말로 보인다. 모르는 값은 엔진이 준 그대로(기록 표라 숨기지 않는다).
function wordOf(key: string, v: string): string {
  if (key === "algorithm") return Object.hasOwn(ALGORITHM_NAMES, v) ? ALGORITHM_NAMES[v] : v
  if (key === "problem_type") return Object.hasOwn(PROBLEM_NAMES, v) ? PROBLEM_NAMES[v] : taskWord(v)
  if (key === "validation_metric" || key === "primary_metric_name") return Object.hasOwn(METRIC_NAME_TABLE, v) ? METRIC_NAME_TABLE[v].label : v
  return trainRecordWord(key, v)
}

function cellText(key: string, v: unknown): { text: string; empty: boolean } {
  const t = valueText(v)
  if (t.empty) return t
  if (key === "elapsed_seconds") return { text: `${t.text}초`, empty: false }
  return { text: wordOf(key, t.text), empty: false }
}

// 결과 받기 칸의 「찾은 길」. 모르는 값은 그대로.
export function foundByText(v: unknown): string {
  return trainRecordWord("found_by", valueText(v).text)
}

const isRecord = (v: unknown): v is ReportRecord => typeof v === "object" && v !== null && !Array.isArray(v)

// 묶음 객체가 있으면 그 객체, 통째로 null 이면 null. log 는 몸통 맨 위에서 읽는다.
function sourceOf(report: TrainRunReport, group: ReportGroup): ReportRecord | null {
  if (group === "log") return "log" in report ? { log: report.log } : {}
  const src: unknown = report[group as Exclude<ReportGroup, "log" | "events">]
  return isRecord(src) ? src : null
}

// 묶음이 있는데 칸 열쇠가 없으면 「몸통에 없는 칸」, 값이 null 이거나 묶음이 통째로 null 이면 「엔진 기록 없음」.
function cellOf(src: ReportRecord | null, key: string): { text: string; empty: boolean; missing: boolean } {
  if (src === null) return { ...cellText(key, null), missing: false }
  if (!(key in src)) return { text: MISSING_KEY, empty: true, missing: true }
  return { ...cellText(key, src[key]), missing: false }
}

const TOP_KEYS = new Set(["run", "recipe", "result", "model_file", "events", "container", "log"])

function rowsGroup(report: TrainRunReport, group: ReportGroup): RowsGroupView {
  const src = sourceOf(report, group)
  const fields = fieldsOf(group)
  const rows: ReportRow[] = fields.map((f) => ({
    no: f.no,
    label: f.label,
    path: fieldPath(group, f.key),
    ...cellOf(src, f.key),
  }))
  const known = new Set(fields.map((f) => f.key))
  for (const k of Object.keys(src ?? {})) {
    if (known.has(k)) continue
    rows.push({ no: null, label: UNLISTED_LABEL, path: fieldPath(group, k), ...cellOf(src, k) })
  }
  if (group === "log") {
    // 몸통 맨 위에 목록에 없는 칸이 생겨도 숨기지 않는다.
    const top = report as unknown as ReportRecord
    for (const k of Object.keys(top)) {
      if (!TOP_KEYS.has(k)) rows.push({ no: null, label: UNLISTED_LABEL, path: k, ...valueText(top[k]), missing: false })
    }
  }
  return { kind: "rows", group, groupLabel: GROUP_LABELS[group], rows }
}

function eventsGroup(report: TrainRunReport): TableGroupView {
  const fields = fieldsOf("events")
  const events = Array.isArray(report.events) ? report.events.filter(isRecord) : []
  const known = new Set(fields.map((f) => f.key))
  const extraKeys: string[] = []
  for (const ev of events) {
    for (const k of Object.keys(ev)) if (!known.has(k) && !extraKeys.includes(k)) extraKeys.push(k)
  }
  const columns: ReportColumn[] = [
    ...fields.map((f) => ({ no: f.no, label: f.label, path: fieldPath("events", f.key) })),
    ...extraKeys.map((k) => ({ no: null, label: UNLISTED_LABEL, path: fieldPath("events", k) })),
  ]
  const keys = [...fields.map((f) => f.key), ...extraKeys]
  const lines = events.map((ev) => keys.map((k) => (k in ev ? cellText(k, ev[k]).text : MISSING_KEY)))
  return { kind: "table", group: "events", groupLabel: GROUP_LABELS.events, columns, lines }
}

export function reportRows(report: TrainRunReport): ReportGroupView[] {
  return GROUP_ORDER.map((g) => (g === "events" ? eventsGroup(report) : rowsGroup(report, g)))
}

export type VerdictKind = "passed" | "below_threshold" | "not_set" | "no_result" | "unknown"

export function verdictView(report: TrainRunReport): { kind: VerdictKind; text: string } {
  if (!isRecord(report.result)) return { kind: "no_result", text: "결과가 기록되지 않았습니다." }
  const v = report.result.validation_verdict
  switch (v) {
    case "passed":
      return { kind: "passed", text: "합격 임계값을 넘었습니다." }
    case "below_threshold":
      return { kind: "below_threshold", text: "합격 임계값에 못 미쳐 모델을 만들지 않았습니다." }
    case "not_set":
      return { kind: "not_set", text: "합격 임계값을 정하지 않았습니다." }
    default:
      return { kind: "unknown", text: `알 수 없는 값: ${valueText(v).text}` }
  }
}

export type DownloadKind = "none" | "conflict" | "purged" | "absent" | "unknown" | "ready"

// 내려받기 판단. 엔진 내려받기와 같은 순서. 모르면 받게 하지 않는다.
export function downloadView(report: TrainRunReport): { kind: DownloadKind; text: string } {
  const f = report.model_file
  if (!isRecord(f)) return { kind: "none", text: "모델 파일 기록이 없습니다." }
  if (f.found_by === "conflict") {
    return { kind: "conflict", text: "기록이 서로 맞지 않아 내려받을 수 없습니다." }
  }
  const purgedAt = f.purged_at
  if ((purgedAt !== null && purgedAt !== undefined) || f.file_state === "purged") {
    const when = purgedAt === null || purgedAt === undefined ? "" : `(지운 시각 ${valueText(purgedAt).text})`
    return { kind: "purged", text: `모델 파일이 삭제되었습니다${when}.` }
  }
  if (f.file_state === "absent") return { kind: "absent", text: "기록은 있으나 파일이 없습니다." }
  if (f.file_state === "present") return { kind: "ready", text: "내려받을 수 있습니다" }
  return { kind: "unknown", text: "내려받기 상태를 알 수 없습니다." }
}
