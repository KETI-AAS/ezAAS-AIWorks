"use client"

import { Download, FileSpreadsheet, Plus, Trash2 } from "lucide-react"
import { useRef, useState } from "react"

import type { ScreenFeature } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { loadCsv, toCsv } from "@/lib/works/table-infer/csv"
import {
  checkRows,
  emptyRow,
  formatBytes,
  initialRows,
  isOutside,
  kindOf,
  outOfRangeRows,
  parseJsonRows,
  rangeText,
  rowsToJsonText,
  toTextRows,
  type InputState,
  type Prepared,
  type Row,
  type TextRow,
} from "@/lib/works/table-infer/fields"

const TABS = [
  { id: "direct", label: "직접 입력" },
  { id: "json", label: "JSON" },
  { id: "csv", label: "CSV" },
] as const

/** 직접 입력 표에 그리는 줄 수의 끝. 더 많은 줄도 보내는 데는 그대로 쓰인다. */
const MAX_RENDERED_ROWS = 100
const PREVIEW_ROWS = 8

const button = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"

/** 다른 탭으로 옮길 때 적던 값을 같이 옮긴다. */
export function switchTab(fields: ScreenFeature[], state: InputState, next: InputState["tab"]): InputState {
  if (next === "json" && state.tab === "direct") return { ...state, tab: next, jsonText: rowsToJsonText(fields, state.rows) }
  if (next === "direct" && state.tab === "json") {
    const parsed = parseJsonRows(state.jsonText)
    return parsed.ok ? { ...state, tab: next, rows: toTextRows(fields, parsed.rows) } : { ...state, tab: next }
  }
  return { ...state, tab: next }
}

function FieldHead({ f }: { f: ScreenFeature }) {
  const range = rangeText(f)
  return (
    <span className="flex flex-col gap-0.5">
      <span className="break-all font-mono text-xs font-semibold text-foreground">
        {f.name}
        {(f.is_required ?? true) ? <span className="ml-0.5 text-destructive">*</span> : null}
      </span>
      {f.description ? <span className="text-xs font-normal leading-snug text-muted-foreground">{f.description}</span> : null}
      {f.unit ? <span className="text-[11px] font-normal text-muted-foreground">단위 {f.unit}</span> : null}
      {range ? <span className="text-[11px] font-normal text-muted-foreground">{range}</span> : null}
    </span>
  )
}

function Cell({ f, row, value, invalid, disabled, onChange }: { f: ScreenFeature; row: number; value: string; invalid: boolean; disabled: boolean; onChange: (v: string) => void }) {
  const kind = kindOf(f)
  const label = `${row + 1}번째 줄 ${f.name}`
  const outside = (kind === "number" || kind === "int") && value.trim() !== "" && isOutside(f, Number(value))
  const look = cn(
    "h-10 w-full min-w-24 rounded-lg border bg-background px-2 text-[15px] tabular-nums outline-none focus:ring-2 disabled:opacity-60",
    invalid ? "border-destructive focus:ring-destructive/20" : "border-input focus:border-primary focus:ring-primary/20",
  )
  const options = kind === "category" ? (f.allowed_values ?? []) : kind === "bool" ? ["true", "false"] : null
  return (
    <>
      {options ? (
        <select aria-label={label} aria-invalid={invalid} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={look}>
          <option value="">고르기</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input aria-label={label} aria-invalid={invalid} value={value} disabled={disabled} inputMode={kind === "number" || kind === "int" ? "decimal" : undefined} onChange={(e) => onChange(e.target.value)} className={look} />
      )}
      {outside ? <span className="mt-1 block text-[11px] text-warning-foreground">범위 밖</span> : null}
    </>
  )
}

function DirectTable({ fields, rows, errors, disabled, onRows }: { fields: ScreenFeature[]; rows: TextRow[]; errors: Set<string>; disabled: boolean; onRows: (rows: TextRow[]) => void }) {
  const shown = rows.slice(0, MAX_RENDERED_ROWS)
  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-[26rem] overflow-auto rounded-xl ring-1 ring-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/60">
            <tr>
              <th scope="col" className="px-3 py-2 align-top font-medium text-muted-foreground">줄</th>
              {fields.map((f) => (
                <th key={f.name} scope="col" className="px-2 py-2 align-top">
                  <FieldHead f={f} />
                </th>
              ))}
              <th scope="col" className="px-2 py-2">
                <span className="sr-only">지우기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, r) => (
              <tr key={r} className="border-t border-border">
                <td className="px-3 py-2 align-top text-muted-foreground">{r + 1}</td>
                {fields.map((f) => (
                  <td key={f.name} className="px-2 py-2 align-top">
                    <Cell f={f} row={r} value={row[f.name] ?? ""} invalid={errors.has(`${r}:${f.name}`)} disabled={disabled} onChange={(v) => onRows(rows.map((x, i) => (i === r ? { ...x, [f.name]: v } : x)))} />
                  </td>
                ))}
                <td className="px-2 py-2 align-top">
                  <button type="button" aria-label={`${r + 1}번째 줄 지우기`} disabled={disabled || rows.length <= 1} onClick={() => onRows(rows.filter((_, i) => i !== r))} className="rounded-lg p-2.5 text-muted-foreground hover:bg-muted disabled:opacity-40">
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > MAX_RENDERED_ROWS ? <p className="text-sm text-muted-foreground">전체 {rows.length}줄 중 {MAX_RENDERED_ROWS}줄만 보여요. 나머지 줄도 그대로 보내요.</p> : null}
      <div>
        <button type="button" disabled={disabled || rows.length >= MAX_RENDERED_ROWS} onClick={() => onRows([...rows, emptyRow(fields)])} className={button}>
          <Plus aria-hidden className="size-4" /> 줄 추가
        </button>
      </div>
    </div>
  )
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export function TableInputCard({
  fields,
  state,
  prepared,
  attempted,
  baseline,
  sampleCsv,
  answerColumn,
  templateName,
  disabled,
  onChange,
}: {
  fields: ScreenFeature[]
  state: InputState
  prepared: Prepared
  /** 실행을 한 번 눌렀는가. 누르기 전에는 빈 칸을 빨갛게 하지 않는다. */
  attempted: boolean
  baseline: Row[] | null
  sampleCsv: { name: string; text: string } | null
  answerColumn: string | null
  templateName: string
  disabled: boolean
  onChange: (next: InputState) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [readError, setReadError] = useState<string | null>(null)

  const take = async (file: File | undefined) => {
    if (!file) return
    setReadError(null)
    try {
      onChange({ ...state, csv: loadCsv(fields, answerColumn, { name: file.name, size: file.size, file, text: await file.text() }) })
    } catch {
      setReadError("파일을 읽지 못했어요.")
    }
  }

  const csv = state.csv
  const outside = prepared.ok ? prepared.input.outOfRange.length : outOfRangeRows(fields, checkRows(fields, state.tab === "csv" ? (csv?.rows ?? []) : state.rows).rows).length
  const errors = !prepared.ok && attempted ? prepared.errors : []
  const noRange = fields.every((f) => rangeText(f) === null)

  return (
    <section aria-label="입력" className="flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="넣는 방법" className="flex gap-1 rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button key={t.id} role="tab" type="button" aria-selected={state.tab === t.id} disabled={disabled} onClick={() => onChange(switchTab(fields, state, t.id))} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", state.tab === t.id ? "bg-card shadow-sm" : "text-muted-foreground")}>
              {t.label}
            </button>
          ))}
        </div>
        {baseline?.length ? (
          <button type="button" disabled={disabled} title="데이터셋 첫 줄을 다시 채워요" onClick={() => onChange({ ...state, tab: "direct", rows: initialRows(fields, baseline) })} className={button}>
            기준 입력
          </button>
        ) : null}
      </div>

      {noRange ? <p className="text-sm text-muted-foreground">학습 범위 아직 없음</p> : null}

      {state.tab === "direct" ? (
        <DirectTable fields={fields} rows={state.rows} errors={new Set(errors.map((e) => `${e.row}:${e.field}`))} disabled={disabled} onRows={(rows) => onChange({ ...state, rows })} />
      ) : null}

      {state.tab === "json" ? (
        <label className="flex flex-col gap-2">
          <span className="text-[15px] font-medium">줄마다 객체 하나, 전체는 배열</span>
          <textarea value={state.jsonText} disabled={disabled} onChange={(e) => onChange({ ...state, jsonText: e.target.value })} rows={10} spellCheck={false} className="rounded-lg border border-input bg-background p-3 font-mono text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
        </label>
      ) : null}

      {state.tab === "csv" ? (
        <div className="flex flex-col gap-4">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!disabled) void take(e.dataTransfer.files[0])
            }}
            className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border p-6 text-center"
          >
            <FileSpreadsheet aria-hidden className="size-9 text-primary" />
            <p className="text-[15px] text-muted-foreground">첫 줄은 칸 이름이에요. 이름은 모델의 입력 이름과 똑같아야 해요.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" disabled={disabled} onClick={() => fileRef.current?.click()} className={button}>
                CSV 고르기
              </button>
              <button type="button" onClick={() => download(templateName, toCsv(fields.map((f) => f.name), []))} className={button}>
                <Download aria-hidden className="size-4" /> CSV 양식 받기
              </button>
              {sampleCsv ? (
                <button type="button" disabled={disabled} onClick={() => onChange({ ...state, csv: loadCsv(fields, answerColumn, { name: sampleCsv.name, size: new TextEncoder().encode(sampleCsv.text).length, file: null, text: sampleCsv.text }) })} className={button}>
                  견본 CSV로 채우기
                </button>
              ) : null}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="CSV 파일"
              onChange={(e) => {
                void take(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </div>
          {readError ? (
            <p role="alert" className="text-sm text-destructive">
              {readError}
            </p>
          ) : null}
          {csv ? (
            <div className="flex flex-col gap-2 text-sm">
              <p>
                <span className="font-semibold">{csv.name}</span>
                <span className="text-muted-foreground"> · {csv.rows.length}줄 · {formatBytes(csv.size)}</span>
              </p>
              {csv.answers ? <p className="text-muted-foreground">정답 열이 있어요. 결과에서 오차를 같이 보여 줘요.</p> : null}
              {csv.ignored.length && !csv.answers ? <p className="text-muted-foreground">쓰지 않는 열 {csv.ignored.length}개</p> : null}
              {csv.problems.slice(0, 3).map((p) => (
                <p key={p} className="text-warning-foreground">{p}</p>
              ))}
              {csv.rows.length ? (
                <>
                  <div className="overflow-x-auto rounded-xl ring-1 ring-border">
                    <table className="w-full text-left font-mono text-xs tabular-nums">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-medium">#</th>
                          {fields.map((f) => (
                            <th key={f.name} scope="col" className="px-3 py-2 font-medium">{f.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csv.rows.slice(0, PREVIEW_ROWS).map((row, r) => (
                          <tr key={r} className="border-t border-border">
                            <td className="px-3 py-1.5 text-muted-foreground">{r + 1}</td>
                            {fields.map((f) => (
                              <td key={f.name} className="px-3 py-1.5">{row[f.name]}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-muted-foreground">{csv.rows.length > PREVIEW_ROWS ? `전체 ${csv.rows.length}줄 중 ${PREVIEW_ROWS}줄을 보여요.` : `${csv.rows.length}줄 모두 보여요.`}</p>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {errors.length ? (
        <div role="alert" className="flex flex-col gap-1 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {errors.slice(0, 3).map((e) => (
            <p key={`${e.row}:${e.field}`}>{e.message}</p>
          ))}
          {errors.length > 3 ? <p>외 {errors.length - 3}칸</p> : null}
        </div>
      ) : null}

      {outside > 0 ? <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground">범위 밖 {outside}줄 — 그대로 실행할 수 있어요</p> : null}
      {prepared.ok && prepared.input.route === "job" ? <p className="text-sm text-muted-foreground">{formatBytes(prepared.input.bytes)} → 큰 추론으로 넘어가요</p> : null}
    </section>
  )
}
