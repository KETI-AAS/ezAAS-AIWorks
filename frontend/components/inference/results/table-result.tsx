"use client"

import { Download } from "lucide-react"
import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import type { OutputField } from "@/lib/inference/contract"
import { toCsv } from "@/lib/inference/csv"
import { compactJson, formatOutput } from "@/lib/inference/result-registry"
import { cn } from "@/lib/utils"

import { JsonResult } from "./json-result"
import { PERCENT_NOTE, RoundingNote } from "./rounding-note"

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

export const RESULT_PAGE_SIZE = 50

// 계약에 있는데 답의 어느 줄에도 없는 결과 칸 이름.
export function declaredMissing(outputs: OutputField[], records: Row[]): string[] {
  return outputs.filter((o) => !records.some((r) => o.name in r)).map((o) => o.name)
}

// label 결과 칸에 labels 가 있고 값이 그 순번이면 이름을 보인다. 아니면 null(값 그대로).
export function labelName(o: OutputField, v: unknown): string | null {
  if (o.kind !== "label" || !o.labels) return null
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < o.labels.length ? o.labels[v] : null
}

function shown(o: OutputField, v: unknown): string {
  const name = labelName(o, v)
  return name !== null ? `${name} (${String(v)})` : formatOutput(o, v)
}

const rawText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? compactJson(v) : String(v))

function downloadCsv(text: string) {
  // 엑셀이 한글을 깨뜨리지 않도록 맨 앞에 BOM 을 붙인다.
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = "추론결과.csv"
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 계약의 결과 칸 순서대로 놓고, 답에 더 있는 칸도 버리지 않고 뒤에 붙인다.
// inputRows · inputColumns: 보낸 입력(내려받는 CSV 에 같이 넣는다). outOfRangeRows: 입력이 학습 범위 밖이었던 줄(0부터).
export function TableResult({
  outputs,
  predictions,
  inputRows,
  inputColumns,
  outOfRangeRows,
}: {
  outputs: OutputField[]
  predictions: unknown[]
  inputRows?: Row[]
  inputColumns?: string[]
  outOfRangeRows?: number[]
}) {
  const [filter, setFilter] = useState<"all" | "range">("all")
  const [page, setPage] = useState(0)
  const outSet = useMemo(() => new Set(outOfRangeRows ?? []), [outOfRangeRows])

  // 객체가 아닌 예측이 섞이면 칸을 가정할 수 없어 JSON 으로 보인다.
  if (predictions.some((p) => !isRecord(p))) {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 AAS 출력 칸과 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={predictions} />
      </div>
    )
  }

  const records = predictions as Row[]
  const declared = new Set(outputs.map((o) => o.name))
  const extras: string[] = []
  for (const r of records) for (const k of Object.keys(r)) if (!declared.has(k) && !extras.includes(k)) extras.push(k)
  const missing = declaredMissing(outputs, records)

  const hasRange = outOfRangeRows !== undefined
  const visible = records.map((_, i) => i).filter((i) => filter === "all" || outSet.has(i))
  const pages = Math.max(1, Math.ceil(visible.length / RESULT_PAGE_SIZE))
  const cur = Math.min(page, pages - 1)
  const slice = visible.slice(cur * RESULT_PAGE_SIZE, (cur + 1) * RESULT_PAGE_SIZE)

  const showsPercent = outputs.some((o) => o.kind === "probability" && records.some((r) => typeof r[o.name] === "number"))

  const exportCsv = () => {
    const inCols = inputRows ? (inputColumns ?? Object.keys(inputRows[0] ?? {})) : []
    const labelCols = outputs.filter((o) => o.kind === "label" && o.labels)
    const headers = ["줄", ...inCols, ...outputs.map((o) => o.name), ...labelCols.map((o) => `${o.name}_이름`), ...extras]
    const body = records.map((r, i) => [
      i + 1,
      ...inCols.map((c) => inputRows?.[i]?.[c]),
      ...outputs.map((o) => (o.name in r ? r[o.name] : "")),
      ...labelCols.map((o) => labelName(o, r[o.name]) ?? ""),
      ...extras.map((k) => r[k]),
    ])
    downloadCsv(toCsv(headers, body))
  }

  const filterButton = (value: "all" | "range", label: string, count: number) => (
    <Button
      variant={filter === value ? "secondary" : "ghost"}
      size="sm"
      aria-pressed={filter === value}
      data-testid={`result-filter-${value}`}
      onClick={() => {
        setFilter(value)
        setPage(0)
      }}
    >
      {label} {count}
    </Button>
  )

  return (
    <div className="flex flex-col gap-2">
      {missing.length > 0 ? (
        <p
          data-testid="output-mismatch"
          className="rounded-lg border border-amber-400 bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
        >
          계약에 있는 결과 칸이 답에 없습니다: <span className="font-mono">{missing.join(", ")}</span>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {filterButton("all", "전체", records.length)}
          {hasRange ? filterButton("range", "범위 밖", outSet.size) : null}
        </div>
        <Button variant="outline" size="sm" data-testid="result-csv" onClick={exportCsv}>
          <Download />
          CSV 내려받기
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-sm" data-testid="result-table">
          <thead className="bg-muted/35">
            <tr>
              <th className="sticky left-0 z-10 border-b border-r border-border bg-muted px-3 py-2 text-center font-semibold">줄</th>
              {outputs.map((o) => (
                <th key={o.name} className="border-b border-r border-border bg-primary/5 px-3 py-2 text-left font-mono text-xs">
                  {o.name}
                  {o.unit ? <span className="ml-1 font-sans text-muted-foreground">({o.unit})</span> : null}
                </th>
              ))}
              {extras.map((k) => (
                <th key={k} className="border-b border-r border-border px-3 py-2 text-left font-mono text-xs text-muted-foreground">
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((i) => {
              const r = records[i]
              return (
                <tr key={i} className={cn(outSet.has(i) && "bg-amber-50/60 dark:bg-amber-950/20")}>
                  <td className="sticky left-0 z-10 border-b border-r border-border bg-background px-3 py-2 text-center font-mono text-muted-foreground">
                    {i + 1}
                  </td>
                  {outputs.map((o) => (
                    <td
                      key={o.name}
                      title={o.kind === "probability" && typeof r[o.name] === "number" ? compactJson(r[o.name]) : undefined}
                      className="border-b border-r border-border bg-primary/[0.03] px-3 py-2 font-mono"
                    >
                      {o.name in r ? shown(o, r[o.name]) : <span className="text-muted-foreground">—</span>}
                    </td>
                  ))}
                  {extras.map((k) => (
                    <td key={k} className="border-b border-r border-border px-3 py-2 font-mono text-muted-foreground">
                      {k in r ? rawText(r[k]) : ""}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {showsPercent ? <RoundingNote>{PERCENT_NOTE}</RoundingNote> : null}
      {visible.length > RESULT_PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground" data-testid="result-pager">
          <span>
            {visible.length}줄 중 {cur * RESULT_PAGE_SIZE + 1}~{cur * RESULT_PAGE_SIZE + slice.length}줄
          </span>
          <span className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
              이전
            </Button>
            <span className="px-1">
              {cur + 1} / {pages}
            </span>
            <Button variant="outline" size="sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
              다음
            </Button>
          </span>
        </div>
      ) : null}
    </div>
  )
}
