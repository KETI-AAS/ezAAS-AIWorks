"use client"

import { AlertTriangle, CheckCircle2, ChevronRight, Info, Loader2, XCircle } from "lucide-react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import type { DatasetReadView } from "@/lib/register/dataset-read"
import { FIELD_NAME } from "@/lib/register/field-names"

const ROLE = { input: "입력 (Input)", target: "맞히는 열 (Target)", extra: "적혀 있지 않음", data: "입력으로 씀 (AAS 정의 없음)" } as const

/** 접힌 줄에 보일 셈: AAS 입력 · 맞히는 열 · 그 밖 열 · 없는 열 */
function tableSummary(table: { role: "input" | "target" | "extra" | "data"; found: boolean }[]): string {
  const n = (f: (r: (typeof table)[number]) => boolean) => table.filter(f).length
  const parts = [
    n((r) => r.role === "input") ? `AAS 입력 ${n((r) => r.role === "input")}` : null,
    n((r) => r.role === "data") ? `입력으로 씀 ${n((r) => r.role === "data")}` : null,
    n((r) => r.role === "target") ? `맞히는 열 ${n((r) => r.role === "target")}` : null,
    n((r) => r.role === "extra") ? `그 밖 ${n((r) => r.role === "extra")}` : null,
    n((r) => !r.found) ? `없음 ${n((r) => !r.found)}` : null,
  ].filter(Boolean)
  return `${table.length}줄 (${parts.join(" · ")})`
}

/** ① 데이터셋 단계에서 파일을 올리면 바로 보이는 「읽은 결과」. 행 수 · 열 수 · AAS 입력 열 · 맞히는 열, 어긋나면 무엇이 틀렸는지와 할 일. */
export function DatasetRead({ view, told = false }: { view: DatasetReadView | null; /** 까닭을 파일 칸에서 이미 말했다 — 같은 말을 여기서 되풀이하지 않는다 */ told?: boolean }) {
  if (!view || (told && view.state === "unreadable" && view.severe)) return null
  return (
    <section aria-label="데이터셋 읽은 결과" data-dataset-read={view.state} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4 md:p-5">
      <h4 className="flex items-center gap-1 text-[15px] font-semibold">
        {FIELD_NAME.datasetRead}
        <TermTip k="datasetRead" />
      </h4>
      {view.state === "reading" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" /> 데이터셋 파일을 읽는 중이에요
        </p>
      ) : view.state === "unreadable" ? (
        view.severe ? (
          <p data-dataset-unreadable role="alert" className="flex items-start gap-1.5 text-sm font-medium leading-relaxed text-destructive">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {view.reason}
          </p>
        ) : (
          <p data-dataset-unreadable="info" className="flex items-start gap-1.5 text-sm leading-relaxed text-muted-foreground">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {view.reason}
          </p>
        )
      ) : (
        <>
          {told && view.verdict.tone === "fail" ? null : (
          <p data-read-verdict={view.verdict.tone} role={view.verdict.tone === "fail" ? "alert" : undefined} className={cn("flex flex-col gap-0.5 rounded-lg px-3 py-2.5 text-sm", view.verdict.tone === "fail" ? "border border-destructive/50 bg-destructive/10 text-destructive" : view.verdict.tone === "ok" ? "bg-success/10 text-success" : "bg-muted/50 text-muted-foreground")}>
            <span className="flex items-center gap-1.5 font-semibold">
              {view.verdict.tone === "fail" ? <XCircle aria-hidden className="size-4 shrink-0" /> : view.verdict.tone === "ok" ? <CheckCircle2 aria-hidden className="size-4 shrink-0" /> : <Info aria-hidden className="size-4 shrink-0" />}
              {view.verdict.title}
            </span>
            {view.verdict.todo ? <span className="pl-[22px] font-medium">할 일: {view.verdict.todo}</span> : null}
          </p>
          )}
          {view.notes?.map((note) => (
            <p key={note} data-read-note role="status" className="flex items-start gap-1.5 text-sm leading-relaxed text-warning-strong">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {note}
            </p>
          ))}
          <p className="text-sm text-muted-foreground">
            행 수 (Rows) <span className="font-medium text-foreground">{view.rows}</span> · 열 수 (Columns) <span className="font-medium text-foreground">{view.columns}</span>
          </p>
          {/* 열 대조 표는 열고 닫기(사람 12-23). 접힌 채로 몇 개를 맞댔는지 보이고, 맞지 않는 열이 있으면 처음부터 연다 */}
          <details data-read-details open={view.verdict.tone === "fail"} className="group rounded-lg border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
              열마다 맞댄 결과 — {tableSummary(view.table)}
            </summary>
          <div className="overflow-x-auto border-t border-border">
            <table data-read-table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">열 이름 (Column)</th>
                  <th scope="col" className="px-3 py-2 font-medium">AAS 에서</th>
                  <th scope="col" className="px-3 py-2 font-medium">데이터셋에</th>
                </tr>
              </thead>
              <tbody>
                {view.table.map((row) => (
                  <tr key={`${row.role}-${row.name}`} data-read-row={row.found ? (row.role === "extra" ? "extra" : "ok") : "missing"} className={cn("border-t border-border", !row.found && "bg-destructive/5")}>
                    <td className="px-3 py-2 font-medium break-all">{row.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">{ROLE[row.role]}</td>
                    <td className={cn("px-3 py-2 font-semibold", !row.found ? "text-destructive" : row.role === "extra" ? (view.extraLeftOut ? "font-normal text-muted-foreground" : "text-warning-foreground") : "text-success")}>
                      {!row.found ? "✕ 없음" : row.role === "extra" ? (view.extraLeftOut ? "있음 · 입력에 넣지 않음" : "! 있음 · 입력에 함께 들어가요") : "✓ 있음"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </details>
        </>
      )}
    </section>
  )
}
