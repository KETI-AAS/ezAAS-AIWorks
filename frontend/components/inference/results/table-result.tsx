"use client"

import { Download } from "lucide-react"
import { Fragment, useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import type { OutputField } from "@/lib/inference/contract"
import {
  ANSWER_HEAD,
  ERROR_HEAD,
  answerDiff,
  columnHelp,
  extraKeys,
  labelName,
  probabilityHeadNote,
  probabilitySubject,
  resultCsvText,
  signedText,
} from "@/lib/inference/result-csv"
import { compactJson, formatOutput } from "@/lib/inference/result-registry"
import { cn } from "@/lib/utils"

import { downloadCsv } from "./download-csv"
import { JsonResult } from "./json-result"
import { PERCENT_NOTE, RoundingNote } from "./rounding-note"

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

export const RESULT_PAGE_SIZE = 50

// 옛 import 자리를 지킨다. 정의는 result-csv.ts.
export { labelName }

// 계약에 있는데 답의 어느 줄에도 없는 결과 칸 이름.
export function declaredMissing(outputs: OutputField[], records: Row[]): string[] {
  return outputs.filter((o) => !records.some((r) => o.name in r)).map((o) => o.name)
}

function shown(o: OutputField, v: unknown): string {
  const name = labelName(o, v)
  return name !== null ? `${name} (${String(v)})` : formatOutput(o, v)
}

const rawText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? compactJson(v) : String(v))

// 계약의 결과 칸 순서대로 놓고, 답에 더 있는 칸도 버리지 않고 뒤에 붙인다.
// inputRows · inputColumns: 보낸 입력(내려받는 CSV 에 같이 넣는다). outOfRangeRows: 입력이 학습 범위 밖이었던 줄(0부터).
// answers: CSV 의 정답 열 값(줄마다 하나). 주면 answerOutput(기본: 첫 출력 칸) 칸 뒤에 「정답」 · 「오차」 칸이 붙는다. 줄 수가 다르면 쓰지 않는다.
export function TableResult({
  outputs,
  predictions,
  inputRows,
  inputColumns,
  outOfRangeRows,
  answers,
  answerOutput,
  onCsv,
  csvBusy,
}: {
  outputs: OutputField[]
  predictions: unknown[]
  inputRows?: Row[]
  inputColumns?: string[]
  outOfRangeRows?: number[]
  answers?: unknown[]
  answerOutput?: string
  // 주면 CSV 단추가 이것을 부른다(파일 결과: 전체를 다시 받아 만든다). busy 동안 꺼진다.
  onCsv?: () => void
  csvBusy?: boolean
}) {
  const [filter, setFilter] = useState<"all" | "range">("all")
  const [page, setPage] = useState(0)
  const outSet = useMemo(() => new Set(outOfRangeRows ?? []), [outOfRangeRows])

  // 객체가 아닌 예측이 섞이면 칸을 가정할 수 없어 JSON 으로 보인다.
  if (predictions.some((p) => !isRecord(p))) {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 모델의 출력 정보와 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={predictions} />
      </div>
    )
  }

  const records = predictions as Row[]
  const extras = extraKeys(outputs, records)
  const missing = declaredMissing(outputs, records)

  const hasRange = outOfRangeRows !== undefined
  const visible = records.map((_, i) => i).filter((i) => filter === "all" || outSet.has(i))
  const pages = Math.max(1, Math.ceil(visible.length / RESULT_PAGE_SIZE))
  const cur = Math.min(page, pages - 1)
  const slice = visible.slice(cur * RESULT_PAGE_SIZE, (cur + 1) * RESULT_PAGE_SIZE)

  const showsPercent = outputs.some((o) => o.kind === "probability" && records.some((r) => typeof r[o.name] === "number"))

  const helps = outputs.map((o) => columnHelp(o, outputs))

  // 정답이 줄마다 맞을 때만 정답 · 오차 칸을 둔다.
  const answerList = answers && answers.length === records.length ? answers : undefined
  const answerAt = answerList ? (answerOutput ?? outputs[0]?.name) : undefined
  const exportCsv = () => downloadCsv(resultCsvText({ outputs, records, inputRows, inputColumns, answers: answerList, answerOutput: answerAt }))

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
          출력 정보에 있는 결과 칸이 답에 없습니다: <span className="font-mono">{missing.join(", ")}</span>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {filterButton("all", "전체", records.length)}
          {hasRange ? filterButton("range", "범위 밖", outSet.size) : null}
        </div>
        <Button variant="outline" size="sm" data-testid="result-csv" disabled={csvBusy} onClick={onCsv ?? exportCsv}>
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
                <Fragment key={o.name}>
                  <th className="border-b border-r border-border bg-primary/5 px-3 py-2 text-left font-mono text-xs">
                    {o.name}
                    {probabilityHeadNote(o, outputs)}
                    {o.unit ? <span className="ml-1 font-sans text-muted-foreground">({o.unit})</span> : null}
                  </th>
                  {o.name === answerAt ? (
                    <>
                      <th className="border-b border-r border-border px-3 py-2 text-left text-xs" data-testid="answer-head">
                        {ANSWER_HEAD}
                      </th>
                      <th className="border-b border-r border-border px-3 py-2 text-left text-xs" data-testid="error-head">
                        {ERROR_HEAD}
                      </th>
                    </>
                  ) : null}
                </Fragment>
              ))}
              {extras.map((k) => (
                <th key={k} className="border-b border-r border-border px-3 py-2 text-left font-mono text-xs text-muted-foreground">
                  {k}
                </th>
              ))}
            </tr>
            {helps.some(Boolean) ? (
              <tr data-testid="result-help-row">
                <td className="sticky left-0 z-10 border-b border-r border-border bg-muted px-3 py-1.5" />
                {outputs.map((o, i) => (
                  <Fragment key={o.name}>
                    <td className="min-w-44 max-w-80 border-b border-r border-border bg-primary/5 px-3 py-1.5 align-top text-xs text-muted-foreground">
                      {helps[i]}
                    </td>
                    {o.name === answerAt ? (
                      <>
                        <td className="border-b border-r border-border px-3 py-1.5" />
                        <td className="border-b border-r border-border px-3 py-1.5" />
                      </>
                    ) : null}
                  </Fragment>
                ))}
                {extras.map((k) => (
                  <td key={k} className="border-b border-r border-border px-3 py-1.5" />
                ))}
              </tr>
            ) : null}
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
                    <Fragment key={o.name}>
                      <td
                        title={o.kind === "probability" && typeof r[o.name] === "number" ? compactJson(r[o.name]) : undefined}
                        className={cn(
                          "border-b border-r border-border bg-primary/[0.03] px-3 py-2 font-mono",
                          o.kind !== "probability" && (o.labels || o.labelNames) && "text-base font-semibold",
                        )}
                      >
                        {o.kind === "probability" && typeof r[o.name] === "number" && probabilitySubject(o, outputs) ? (
                          <span className="mr-1.5 font-sans text-xs text-muted-foreground">{probabilitySubject(o, outputs)} </span>
                        ) : null}
                        {o.name in r ? shown(o, r[o.name]) : <span className="text-muted-foreground">—</span>}
                      </td>
                      {o.name === answerAt && answerList ? <AnswerCells answer={answerList[i]} diff={answerDiff(r[o.name], answerList[i])} /> : null}
                    </Fragment>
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

// 정답 · 오차 두 칸. 정답이 비었거나 오차를 셈할 수 없으면 「—」.
function AnswerCells({ answer, diff }: { answer: unknown; diff: number | null }) {
  const text = rawText(answer)
  return (
    <>
      <td className="border-b border-r border-border px-3 py-2 font-mono" data-testid="answer-cell">
        {text.trim() === "" ? <span className="text-muted-foreground">—</span> : text}
      </td>
      <td className="border-b border-r border-border px-3 py-2 font-mono" data-testid="error-cell">
        {diff === null ? <span className="text-muted-foreground">—</span> : signedText(diff)}
      </td>
    </>
  )
}
