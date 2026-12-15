"use client"

import { Plus, Trash2 } from "lucide-react"
import { useState } from "react"

import { CsvPanel, type CsvFileInfo } from "@/components/deploy-engine/inference/csv-panel"
import { SampleSlot } from "@/components/deploy-engine/inference/sample-head"
import { FieldTitle, IssueSummary, Messages } from "@/components/deploy-engine/inference/input-parts"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { fieldPartFor, filePartFor } from "@/lib/inference/field-registry"
import type { CellIssue, CellNotice } from "@/lib/inference/checks"
import { isFileField, isTableContract, type InferenceContract } from "@/lib/inference/contract"
import { allIndexes, pickedWithin, removeSelected } from "@/lib/inference/row-select"
import { emptyRow, type TextRow } from "@/lib/inference/row-text"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { cn } from "@/lib/utils"

// 직접 입력 표에 그리는 줄 수의 끝. 더 많은 줄은 CSV 로 받는다.
export const MAX_RENDERED_ROWS = 100
const COL_WIDTH = 148
const NUM_WIDTH = 68
const DEL_WIDTH = 40

type Props = {
  contract: InferenceContract
  rows: TextRow[]
  onRowsChange: (rows: TextRow[]) => void
  // CSV 를 읽었을 때 그 파일과 머리 판정을 위로 올린다(파일 그대로 넣을지 가르는 데 쓴다).
  onCsvFile?: (info: CsvFileInfo | null) => void
  errors: CellIssue[]
  notices: CellNotice[]
  disabled: boolean
  sampleRows?: Promise<SampleRows | null> | null
  // 파일 칸의 값은 글자 줄과 따로 다닌다. fileMissing 은 아직 고르지 않아 알려야 할 칸 이름.
  files?: Record<string, File | null>
  onFileChange?: (name: string, file: File | null) => void
  fileMissing?: string[]
}

const at = <T extends { row: number; field: string }>(list: T[], r: number, name: string) =>
  list.filter((x) => x.row === r && x.field === name)

export function InputForm(props: Props) {
  return isTableContract(props.contract) ? <TableInput {...props} /> : <StackedInput {...props} />
}

function StackedInput({ contract, rows, onRowsChange, errors, notices, disabled, files, onFileChange, fileMissing }: Props) {
  // 파일 칸이나 모르는 타입이 섞이면 칸을 쌓아 한 건만 받는다.
  const { inputs } = contract
  const row = rows[0] ?? emptyRow(inputs)
  return (
    <div className="flex flex-col gap-4" data-testid="stacked-form">
      <IssueSummary errors={errors} />
      {inputs.map((f) => {
        if (isFileField(f)) {
          const FilePart = filePartFor(f)
          const missing = fileMissing?.includes(f.name) ?? false
          return (
            <div key={f.name} className="flex flex-col gap-1.5">
              <FieldTitle f={f} />
              <FilePart
                field={f}
                file={files?.[f.name] ?? null}
                onChange={(file) => onFileChange?.(f.name, file)}
                ariaLabel={`파일 ${f.name}`}
                invalid={missing}
                disabled={disabled}
              />
              {missing ? (
                <p role="alert" data-testid="file-missing" className="text-xs text-destructive">
                  파일을 골라 주세요.
                </p>
              ) : null}
            </div>
          )
        }
        const Part = fieldPartFor(f)
        return (
          <div key={f.name} className="flex flex-col gap-1.5">
            <FieldTitle f={f} />
            <Part
              field={f}
              value={row[f.name] ?? ""}
              onChange={(v) => onRowsChange([{ ...row, [f.name]: v }, ...rows.slice(1)])}
              ariaLabel={`1번째 줄 ${f.name}`}
              invalid={at(errors, 0, f.name).length > 0}
              disabled={disabled}
            />
            <Messages errors={at(errors, 0, f.name)} notices={at(notices, 0, f.name)} />
          </div>
        )
      })}
    </div>
  )
}

function TableInput({ contract, rows, onRowsChange, onCsvFile, errors, notices, disabled, sampleRows }: Props) {
  const { inputs } = contract
  const [mode, setMode] = useState<"table" | "csv">("table")
  // 고른 줄. 줄 수가 바뀌면(추가 · 줄마다 지우기 · 견본 · CSV) 번호가 가리키는 줄이 달라지므로 고른 것을 버린다.
  const [sel, setSel] = useState<{ len: number; idx: number[] }>({ len: 0, idx: [] })
  const setCell = (r: number, name: string, v: string) =>
    onRowsChange(rows.map((row, i) => (i === r ? { ...row, [name]: v } : row)))

  const modeButton = (value: "table" | "csv", label: string) => (
    <Button
      variant={mode === value ? "secondary" : "ghost"}
      size="sm"
      aria-pressed={mode === value}
      data-testid={`input-mode-${value}`}
      onClick={() => setMode(value)}
    >
      {label}
    </Button>
  )

  const head = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-lg border border-border p-0.5" role="group" aria-label="입력 방식">
        {modeButton("table", "표에 쓰기")}
        {modeButton("csv", "CSV")}
      </div>
      {mode === "table" && sampleRows ? (
        <SampleSlot sampleRows={sampleRows} inputs={inputs} disabled={disabled} onRowsChange={onRowsChange} />
      ) : null}
    </div>
  )

  if (mode === "csv") {
    return (
      <div className="flex flex-col gap-3">
        {head}
        <CsvPanel inputs={inputs} rows={rows} onRowsChange={onRowsChange} onFileLoaded={onCsvFile} disabled={disabled} />
      </div>
    )
  }

  const shown = Math.min(rows.length, MAX_RENDERED_ROWS)
  const picked = sel.len === rows.length ? pickedWithin(sel.idx, shown) : []
  const pickRow = (r: number, on: boolean) =>
    setSel({ len: rows.length, idx: on ? [...picked, r] : picked.filter((i) => i !== r) })
  const pickAll = (on: boolean) => setSel({ len: rows.length, idx: on ? allIndexes(shown) : [] })
  const deletePicked = () => {
    onRowsChange(removeSelected(rows, new Set(picked), () => emptyRow(inputs)))
    setSel({ len: 0, idx: [] })
  }
  const tableWidth = NUM_WIDTH + COL_WIDTH * inputs.length + DEL_WIDTH
  return (
    <div className="flex flex-col gap-3">
      {head}
      <IssueSummary errors={errors} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">줄 앞의 칸을 골라 한꺼번에 지울 수 있습니다.</p>
        <Button
          variant="outline"
          size="sm"
          data-testid="delete-picked"
          disabled={disabled || picked.length === 0}
          onClick={deletePicked}
        >
          <Trash2 />
          선택 줄 삭제{picked.length > 0 ? ` (${picked.length})` : ""}
        </Button>
      </div>
      <div className="max-h-[26rem] max-w-full overflow-auto rounded-xl border border-border">
        <Table
          containerClassName="overflow-visible"
          className="border-collapse text-sm"
          style={{ width: tableWidth, tableLayout: "fixed" }}
          data-testid="input-table"
        >
          <colgroup>
            <col style={{ width: NUM_WIDTH }} />
            {inputs.map((f) => (
              <col key={f.name} style={{ width: COL_WIDTH }} />
            ))}
            <col style={{ width: DEL_WIDTH }} />
          </colgroup>
          <TableHeader className="sticky top-0 z-20 bg-muted">
            <TableRow>
              <TableHead className="sticky left-0 z-30 border-b border-r border-border bg-muted px-1 py-2 text-center text-xs font-semibold whitespace-normal">
                <span className="inline-flex items-center gap-1.5">
                  <Checkbox
                    aria-label="전체 줄 선택"
                    data-testid="pick-all"
                    checked={shown > 0 && picked.length === shown}
                    disabled={disabled}
                    onCheckedChange={(on) => pickAll(on === true)}
                  />
                  줄
                </span>
              </TableHead>
              {inputs.map((f) => (
                <TableHead key={f.name} className="border-b border-r border-border px-2 py-1.5 text-left align-top whitespace-normal">
                  <FieldTitle f={f} />
                </TableHead>
              ))}
              <TableHead className="border-b border-border px-1 py-2 whitespace-normal">
                <span className="sr-only">삭제</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, shown).map((row, r) => (
              <TableRow key={r}>
                <TableCell className="sticky left-0 z-10 border-b border-r border-border bg-background px-1 py-2 text-center font-mono text-muted-foreground whitespace-normal">
                  <span className="inline-flex items-center gap-1.5">
                    <Checkbox
                      aria-label={`${r + 1}번째 줄 선택`}
                      checked={picked.includes(r)}
                      disabled={disabled}
                      onCheckedChange={(on) => pickRow(r, on === true)}
                    />
                    {r + 1}
                  </span>
                </TableCell>
                {inputs.map((f) => {
                  const Part = fieldPartFor(f)
                  const cellErrors = at(errors, r, f.name)
                  return (
                    <TableCell key={f.name} className={cn(cn("border-b border-r border-border px-1.5 py-1.5 align-top"), "whitespace-normal")}>
                      <Part
                        field={f}
                        value={row[f.name] ?? ""}
                        onChange={(v) => setCell(r, f.name, v)}
                        ariaLabel={`${r + 1}번째 줄 ${f.name}`}
                        invalid={cellErrors.length > 0}
                        disabled={disabled}
                      />
                      <Messages errors={cellErrors} notices={at(notices, r, f.name)} />
                    </TableCell>
                  )
                })}
                <TableCell className="border-b border-border px-1 py-1.5 align-top whitespace-normal">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${r + 1}번째 줄 삭제`}
                    disabled={disabled || rows.length <= 1}
                    onClick={() => onRowsChange(rows.filter((_, i) => i !== r))}
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {rows.length > MAX_RENDERED_ROWS ? (
        <p className="text-xs text-muted-foreground" data-testid="row-limit-note">
          전체 {rows.length}줄 중 {MAX_RENDERED_ROWS}줄만 보입니다. 줄이 많을 때는{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => setMode("csv")}>
            CSV
          </button>{" "}
          로 올려 주세요. 나머지 줄도 그대로 추론에 쓰입니다.
        </p>
      ) : null}
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || rows.length >= MAX_RENDERED_ROWS}
          onClick={() => onRowsChange([...rows, emptyRow(inputs)])}
        >
          <Plus />
          줄 추가
        </Button>
      </div>
    </div>
  )
}
