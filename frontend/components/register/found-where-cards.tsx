"use client"

// 등록 1 단계 「찾은 자리」 카드 둘(카드 0250): 데이터셋 · 모델 정보를 고른 AAS 의 어느 서브모델에서 무엇으로 찾았고 무슨 값을 읽었나.
// 글과 판정은 lib/register/found-where.ts 한 곳. 여기는 그리기만 한다.
import { Cpu, Database } from "lucide-react"

import type { FoundWhere } from "@/lib/register/found-where"
import { FOUND_TEXT } from "@/lib/register/found-where"
import { cn } from "@/lib/utils"

function FoundCard({ f }: { f: FoundWhere }) {
  const Icon = f.kind === "dataset" ? Database : Cpu
  const on = f.found
  const tone = f.kind === "dataset" ? "chart-3" : "primary"
  return (
    <div
      data-testid={`found-${f.kind}`}
      data-found-by={f.found ? f.by : "none"}
      className={cn(
        "flex min-w-0 items-start gap-3 rounded-xl border p-4",
        on ? (tone === "primary" ? "border-primary/40 bg-primary/5" : "border-chart-3/40 bg-chart-3/5") : "border-border bg-muted/30",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          on ? (tone === "primary" ? "bg-primary/15 text-primary" : "bg-chart-3/15 text-chart-3") : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm font-medium">{FOUND_TEXT.name[f.kind]}</span>
        {f.found ? (
          <>
            <span className="text-sm" data-testid={`found-${f.kind}-where`}>
              <span className="text-muted-foreground">{FOUND_TEXT.submodel} </span>
              <span className="break-all font-medium">{f.submodel}</span>
            </span>
            <span className={cn("text-xs", f.by === "guess" ? "text-foreground" : "text-muted-foreground")} data-testid={`found-${f.kind}-basis`}>
              {f.basis}
            </span>
            {f.key && (
              <span className="truncate text-xs text-muted-foreground" title={f.key}>
                {f.key}
              </span>
            )}
            <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
              {f.values.map((v) => (
                <div key={v.label} className="contents">
                  <dt className="whitespace-nowrap text-muted-foreground">{v.label}</dt>
                  <dd className={cn("truncate", v.missing ? "text-muted-foreground" : "font-medium")} title={v.value}>
                    {v.value}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <span className="text-xs text-muted-foreground" data-testid={`found-${f.kind}-basis`}>
            {f.reason}
          </span>
        )}
      </div>
    </div>
  )
}

export function FoundWhereCards({ dataset, model }: { dataset: FoundWhere; model: FoundWhere }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="found-where">
      <FoundCard f={dataset} />
      <FoundCard f={model} />
    </div>
  )
}
