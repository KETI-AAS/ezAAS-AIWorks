"use client"

import { AlertTriangle, ChevronRight, Info } from "lucide-react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { FIELD_NAME } from "@/lib/register/field-names"
import type { MatchResult, MatchTable as Table } from "@/lib/register/model-match"

const RESULT: Record<MatchResult, { word: string; className: string }> = {
  same: { word: "같음", className: "bg-success/10 text-success" },
  diff: { word: "다름", className: "border border-warning/60 bg-warning/10 text-foreground" },
  unable: { word: "맞대지 못함", className: "bg-muted text-muted-foreground" },
  pass: { word: "통과", className: "bg-success/10 text-success" },
}

/** 「AAS 와 대조」 표: 무엇을 무엇과 맞댔나 — 항목 · 파일에서 읽은 값 · AAS 값 · 결과. 맞대지 못한 항목도 그대로 보인다. */
export function MatchTable({ table }: { table: Table }) {
  return (
    <section aria-label="AAS 와 대조" data-match-table={table.verdict.state} className="flex flex-col gap-2">
      <h4 className="flex items-center gap-1 text-[15px] font-semibold">
        {FIELD_NAME.modelMatch}
        <TermTip k="modelMatch" />
      </h4>
      <p data-match-verdict={table.verdict.state} className={cn("text-sm leading-relaxed", table.verdict.state === "warn" ? "font-semibold" : "text-muted-foreground")}>
        {table.verdict.note}
      </p>
      {table.verdict.issues.length ? (
        <ul aria-label="확인할 것" data-match-issues className="flex flex-col gap-1.5 rounded-lg border border-warning/60 bg-warning/10 px-3 py-2.5">
          {table.verdict.issues.map((text) => (
            <li key={text} className="flex items-start gap-2 text-sm font-medium leading-relaxed">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {table.notes.length ? (
        <ul aria-label="알림" data-match-notes className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
          {table.notes.map((text) => (
            <li key={text} className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* 값이 다른 항목이 있으면 펼쳐 둔다(사람 12-28: 접어 두되 문제가 있으면 펼침) */}
      <details data-match-details open={table.rows.some((r) => r.result === "diff")} className="group rounded-lg border border-border">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
          무엇을 무엇과 맞댔나 — 항목 {table.rows.length}개
        </summary>
        <div className="overflow-x-auto border-t border-border">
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
      </details>
    </section>
  )
}
