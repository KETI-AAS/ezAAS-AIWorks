"use client"

import { FileUp } from "lucide-react"
import { useMemo, useRef, useState } from "react"

import { IssueSummary } from "@/components/inference/input-parts"
import { Button } from "@/components/ui/button"
import { checkRows, formatBytes } from "@/lib/inference/checks"
import { rangeWord, type InputField, type OutputField } from "@/lib/inference/contract"
import { csvToInputRows, parseCsv } from "@/lib/inference/csv"
import { answerCells, splitCsvColumns } from "@/lib/inference/csv-columns"
import type { TextRow } from "@/lib/inference/row-text"
import { cn } from "@/lib/utils"

export const CSV_PREVIEW_ROWS = 20
export const CSV_MAX_BYTES = 20_000_000

type Info = {
  name: string
  bytes: number
  ignored: string[]
  // 정답 열로 알아본 열 이름(모델에는 보내지 않는다). 없으면 null.
  answer: string | null
  missingRequired: string[]
  missingOptional: string[]
  problems: string[]
  loadError?: string
}

const failed = (file: File, loadError: string): Info => ({
  name: file.name,
  bytes: file.size,
  ignored: [],
  answer: null,
  missingRequired: [],
  missingOptional: [],
  problems: [],
  loadError,
})

// 위로 올리는 읽은 파일과 머리 판정. 파일을 못 읽었으면 null.
// extraColumns 는 정답 열도 든 모르는 열 전부다(모르는 열이 있으면 파일 대신 줄로 보내는 규칙을 정답 열도 탄다).
// answers 는 알아본 정답 열의 글(CSV 줄 순서). 알아본 열이 없으면 null.
export type CsvFileInfo = {
  file: File
  extraColumns: string[]
  missingRequired: string[]
  answers: { column: string; values: unknown[] } | null
}

export function CsvPanel({
  inputs,
  rows,
  onRowsChange,
  onFileLoaded,
  outputs,
  disabled,
}: {
  inputs: InputField[]
  // 모델의 출력 칸. CSV 에 정답 열이 있는지 알아보는 데 쓴다.
  outputs: OutputField[]
  rows: TextRow[]
  onRowsChange: (rows: TextRow[]) => void
  onFileLoaded?: (info: CsvFileInfo | null) => void
  disabled: boolean
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [over, setOver] = useState(false)

  const load = async (file: File) => {
    onFileLoaded?.(null)
    if (file.size > CSV_MAX_BYTES) {
      setInfo(failed(file, `${formatBytes(CSV_MAX_BYTES)} 를 넘는 파일은 올릴 수 없습니다.`))
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setInfo(failed(file, "파일을 읽지 못했습니다."))
      return
    }
    const parsed = parseCsv(text)
    const r = csvToInputRows(inputs, parsed)
    if (r.rows.length === 0) {
      setInfo(failed(file, "읽을 줄이 없습니다."))
      return
    }
    const split = splitCsvColumns(parsed.headers, inputs.map((f) => f.name), outputs, r.ignoredColumns)
    setInfo({
      name: file.name,
      bytes: file.size,
      ignored: split.ignored,
      answer: split.answer,
      missingRequired: r.missingRequired,
      missingOptional: r.missingOptional,
      problems: parsed.problems,
    })
    // 필수 칸이 없어도 줄은 넘긴다. 그러면 실행 때 필수 오류로 막힌다.
    onRowsChange(r.rows)
    // 줄을 넘긴 다음에 알린다. 위에서 줄이 바뀌면 파일 정보를 지우므로 순서가 이래야 남는다.
    const answers = split.answer === null ? null : { column: split.answer, values: answerCells(parsed.headers, parsed.rows, split.answer) }
    onFileLoaded?.({ file, extraColumns: r.ignoredColumns, missingRequired: r.missingRequired, answers })
  }

  const loaded = !!info && !info.loadError
  // 올린 줄 전체를 한 번 검사한다. 칸마다 그리지 않고 요약만 만든다.
  const checked = useMemo(() => (loaded ? checkRows(inputs, rows) : null), [loaded, inputs, rows])
  const shown = rows.slice(0, CSV_PREVIEW_ROWS)
  const cellIssue = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of checked?.errors ?? []) {
      if (e.row >= CSV_PREVIEW_ROWS) break
      m.set(`${e.row}|${e.field}`, e.message)
    }
    return m
  }, [checked])
  const blocked = !!info && info.missingRequired.length > 0

  return (
    <div className="flex flex-col gap-3" data-testid="csv-panel">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const f = e.dataTransfer.files[0]
          if (f && !disabled) void load(f)
        }}
        className={cn(
          "flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground",
          over && "border-primary bg-primary/5",
        )}
      >
        <FileUp className="size-5" />
        <p>CSV 파일을 여기에 놓거나 골라 주세요. 첫 줄은 칸 이름이고, 이름은 모델의 입력 이름과 똑같아야 합니다.</p>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          data-testid="csv-file"
          aria-label="CSV 파일"
          disabled={disabled}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ""
          }}
        />
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => fileRef.current?.click()}>
          파일 고르기
        </Button>
      </div>

      {info ? (
        <div className="flex flex-col gap-1.5 text-sm" data-testid="csv-info">
          <p>
            <span className="font-mono font-semibold">{info.name}</span>
            <span className="text-muted-foreground">
              {loaded ? ` · ${rows.length}줄` : ""} · {formatBytes(info.bytes)}
            </span>
          </p>
          {info.loadError ? (
            <p role="alert" className="text-xs text-destructive">
              {info.loadError}
            </p>
          ) : null}
          {info.answer !== null ? (
            <p className="text-xs text-muted-foreground" data-testid="csv-answer">
              정답 열 <span className="font-mono">{info.answer}</span> 로 씁니다 — 모델에는 보내지 않습니다
            </p>
          ) : null}
          {info.ignored.length > 0 ? (
            <p className="text-xs text-muted-foreground" data-testid="csv-ignored">
              쓰지 않는 칸: <span className="font-mono">{info.ignored.join(", ")}</span>
            </p>
          ) : null}
          {info.missingRequired.length > 0 ? (
            <p role="alert" className="text-xs text-destructive" data-testid="csv-missing-required">
              없는 필수 칸: <span className="font-mono">{info.missingRequired.join(", ")}</span> — 이 칸이 있어야 추론할 수 있습니다.
            </p>
          ) : null}
          {info.missingOptional.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              없는 선택 칸: <span className="font-mono">{info.missingOptional.join(", ")}</span>
            </p>
          ) : null}
          {info.problems.slice(0, 3).map((p, i) => (
            <p key={i} className="text-xs text-amber-700 dark:text-amber-400">
              {p}
            </p>
          ))}
        </div>
      ) : null}

      {loaded && checked ? (
        <>
          {blocked ? null : <IssueSummary errors={checked.errors} testId="csv-issues" />}
          {checked.notices.length > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="csv-notices">
              {rangeWord(inputs)} 밖의 값 {checked.notices.length}칸 (추론은 할 수 있습니다)
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground" data-testid="csv-preview-note">
            {rows.length > CSV_PREVIEW_ROWS ? `전체 ${rows.length}줄 중 ${CSV_PREVIEW_ROWS}줄 표시` : `${rows.length}줄 모두 표시`}
          </p>
          <div className="max-w-full overflow-x-auto rounded-xl border border-border">
            <table className="w-max min-w-full border-collapse text-xs" data-testid="csv-preview">
              <thead className="bg-muted/35">
                <tr>
                  <th className="sticky left-0 z-10 w-11 min-w-11 border-b border-r border-border bg-muted px-2 py-1.5 text-center">줄</th>
                  {inputs.map((f) => (
                    <th key={f.name} className="min-w-28 max-w-40 break-all border-b border-r border-border px-2 py-1.5 text-left font-mono">
                      {f.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, r) => (
                  <tr key={r}>
                    <td className="sticky left-0 z-10 border-b border-r border-border bg-background px-2 py-1 text-center font-mono text-muted-foreground">
                      {r + 1}
                    </td>
                    {inputs.map((f) => {
                      const msg = cellIssue.get(`${r}|${f.name}`)
                      return (
                        <td
                          key={f.name}
                          title={msg}
                          className={cn("max-w-40 truncate border-b border-r border-border px-2 py-1 font-mono", msg && "bg-destructive/10 text-destructive")}
                        >
                          {row[f.name] ?? ""}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}
