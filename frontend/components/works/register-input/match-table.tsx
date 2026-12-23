"use client"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { FIELD_NAME } from "@/lib/register/field-names"
import type { MatchResult, MatchTable as Table } from "@/lib/register/model-match"

const RESULT: Record<MatchResult, { word: string; className: string }> = {
  same: { word: "같음", className: "bg-success/10 text-success" },
  diff: { word: "다름", className: "border border-warning/60 bg-warning/10 text-foreground" },
  unable: { word: "맞대지 못함", className: "bg-muted text-muted-foreground" },
}

/** 「AAS 와 대조」 표: 무엇을 무엇과 맞댔나 — 항목 · 파일에서 읽은 값 · AAS 값 · 결과. 맞대지 못한 항목도 그대로 보인다. */
export function MatchTable({ table }: { table: Table }) {
  return (
    <section aria-label="AAS 와 대조" data-match-table={table.verdict.state} className="flex flex-col gap-2">
      <h4 className="flex items-center gap-1 text-[15px] font-semibold">
        {FIELD_NAME.modelMatch}
        <TermTip k="modelMatch" />
      </h4>
      <p data-match-verdict={table.verdict.state} className="text-sm leading-relaxed text-muted-foreground">
        {table.verdict.note}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="sr-only">무엇을 무엇과 맞댔나</caption>
          <thead>
            <tr className="border-b border-border text-left">
              <th scope="col" className="px-3 py-2 font-semibold">항목</th>
              <th scope="col" className="px-3 py-2 font-semibold">파일에서 읽은 값</th>
              <th scope="col" className="px-3 py-2 font-semibold">AAS 값</th>
              <th scope="col" className="px-3 py-2 font-semibold">결과</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {table.rows.map((row) => (
              <tr key={row.item} data-match-row={row.item} data-match-result={row.result}>
                <th scope="row" className="px-3 py-2 text-left align-top font-medium">{row.item}</th>
                <td className="px-3 py-2 align-top break-words">{row.fileValue}</td>
                <td className="px-3 py-2 align-top break-words">{row.aasValue}</td>
                <td className="px-3 py-2 align-top">
                  <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-semibold", RESULT[row.result].className)}>{RESULT[row.result].word}</span>
                  {row.why ? <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">{row.why}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.extras.map((text) => (
        <p key={text} role="status" data-model-read-warning className="text-sm font-medium leading-relaxed">
          {text}
        </p>
      ))}
    </section>
  )
}
