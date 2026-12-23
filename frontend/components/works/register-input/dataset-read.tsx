"use client"

import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import type { DatasetReadView } from "@/lib/register/dataset-read"
import { FIELD_NAME } from "@/lib/register/field-names"

const ICON = { ok: CheckCircle2, warn: AlertTriangle, info: Info } as const

/** ① 데이터셋 단계에서 파일을 올리면 바로 보이는 「읽은 결과」. 행 수 · 열 수 · AAS 입력 열 · 맞히는 열, 어긋나면 무엇이 틀렸는지와 할 일. */
export function DatasetRead({ view }: { view: DatasetReadView | null }) {
  if (!view) return null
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
          <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
            {[
              ["행 수 (Rows)", view.rows],
              ["열 수 (Columns)", `${view.columns} — ${view.columnNames}`],
              ["AAS 입력 열 (Input features)", view.inputs],
              ["맞히는 열 (Target)", view.target],
            ].map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <ul aria-label="읽은 결과 알림" className="flex flex-col gap-1.5">
            {view.lines.map((line) => {
              const Icon = ICON[line.tone]
              return (
                <li key={line.text} data-read-line={line.tone} className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-sm leading-relaxed", line.tone === "warn" ? "border border-warning/60 bg-warning/10 font-medium" : line.tone === "ok" ? "text-success" : "bg-muted/50 text-muted-foreground")}>
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>{line.text}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
