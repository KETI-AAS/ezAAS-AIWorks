"use client"

import { Check, Loader2, X } from "lucide-react"

import { StatePill } from "@/components/registry-engine/register/register-parts"
import type { CheckLine, ValidationGroup, Tone } from "@/lib/register/validation-view"
import { cn } from "@/lib/utils"

// ver2 묶음 검증 카드(ValidationByGroup)의 겉모양. 지금 결과 화면의 「묶음 검증」 에는 데이터셋 카드만 남고, 모델 줄은 「추론 준비 검사」 카드 안(CheckLines)에서 같은 값으로 그린다. 줄의 상태는 lib/register/validation-view 가 결과 화면이 받은 값에서만 만든다.
// 시간차로 넘어가는 칸 · 견본 실패 칸은 없다. 색은 등록 화면의 --reg-* 토큰(StatePill)이고 상태는 색과 함께 글자로도 말한다.

function Marker({ tone }: { tone: Tone }) {
  const base = "flex size-5 flex-none items-center justify-center rounded-full"
  if (tone === "ok") return <span aria-hidden className={cn(base, "bg-[color:var(--reg-ok-bd)] text-white")}><Check className="size-3 stroke-[3.2]" /></span>
  if (tone === "err") return <span aria-hidden className={cn(base, "bg-[color:var(--reg-err-bd)] text-white")}><X className="size-3 stroke-[3.2]" /></span>
  if (tone === "warn") return <span aria-hidden className={cn(base, "border-2 border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)] text-[11px] font-bold leading-none")}>!</span>
  if (tone === "run") return <span aria-hidden className={cn(base, "text-[color:var(--reg-run-fg)]")}><Loader2 className="size-4 animate-spin" /></span>
  return <span aria-hidden className={cn(base, "border-2 border-border bg-card")} />
}

/** 검사 줄들(상태 표시 + 이름 + 낱말 + 글). 모델 줄은 「추론 준비 검사」 카드 안에서, 데이터셋 줄은 「묶음 검증」 카드 안에서 같은 모양으로 그린다. */
export function CheckLines({ groupKey, lines }: { groupKey: ValidationGroup["key"]; lines: CheckLine[] }) {
  return (
    <ul className="flex list-none flex-col gap-1.5 p-0">
      {lines.map((l) => (
        <li
          key={l.key}
          data-testid={`validation-line-${groupKey}-${l.key}`}
          data-tone={l.tone}
          className={cn("flex items-start gap-2.5 rounded-lg px-3 py-2 text-[14.5px]", l.tone === "warn" ? "bg-[color:var(--reg-warn-bg)]" : l.tone === "err" ? "bg-[color:var(--reg-err-bg)]" : "bg-muted/40")}
        >
          <span className="mt-0.5"><Marker tone={l.tone} /></span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span className="font-semibold">{l.label}</span>
              <span
                className={cn(
                  "text-[13.5px] font-semibold",
                  l.tone === "ok" && "text-[color:var(--reg-ok-fg)]",
                  l.tone === "err" && "text-[color:var(--reg-err-fg)]",
                  l.tone === "warn" && "text-[color:var(--reg-warn-fg)]",
                  l.tone === "run" && "text-[color:var(--reg-run-fg)]",
                  l.tone === "wait" && "text-muted-foreground",
                )}
              >
                {l.word}
              </span>
            </div>
            {l.text && <p className={cn("break-words text-[13.5px]", l.tone === "warn" ? "text-[color:var(--reg-warn-fg)]" : l.tone === "err" ? "text-[color:var(--reg-err-fg)]" : "text-muted-foreground")}>{l.text}</p>}
          </div>
        </li>
      ))}
    </ul>
  )
}

export function ValidationGroups({ groups }: { groups: ValidationGroup[] }) {
  return (
    <section aria-label="묶음 검증" data-testid="validation-groups" className="flex flex-col gap-3">
      <h3 className="text-[17px] font-semibold">묶음 검증</h3>
      <div className={cn("grid gap-4", groups.length > 1 && "md:grid-cols-2")}>
        {groups.map((g) => (
          <div
            key={g.key}
            data-testid={`validation-card-${g.key}`}
            data-tone={g.tone}
            className="flex min-w-0 flex-col gap-3 rounded-[14px] border-[1.5px] border-border bg-card p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[15.5px] font-semibold">{g.title}</span>
              <StatePill tone={g.tone} spin={g.tone === "run"}>
                {g.word}
              </StatePill>
            </div>
            <CheckLines groupKey={g.key} lines={g.lines} />
          </div>
        ))}
      </div>
    </section>
  )
}
