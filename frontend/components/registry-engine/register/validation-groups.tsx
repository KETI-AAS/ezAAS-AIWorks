"use client"

import { Check, Loader2, X } from "lucide-react"
import { Fragment } from "react"

import type { CheckLine, ValidationGroup, Tone } from "@/lib/register/validation-view"
import { cn } from "@/lib/utils"

// 자산 검증 카드 안의 검사 줄. 줄의 상태는 lib/register/validation-view 가 결과 화면이 받은 값에서만 만든다.
// 색은 등록 화면의 --reg-* 토큰이고 상태는 색과 함께 글자로도 말한다.

function Marker({ tone }: { tone: Tone }) {
  const base = "flex size-5 flex-none items-center justify-center rounded-full"
  if (tone === "ok") return <span aria-hidden className={cn(base, "bg-[color:var(--reg-ok-bd)] text-white")}><Check className="size-3 stroke-[3.2]" /></span>
  if (tone === "err") return <span aria-hidden className={cn(base, "bg-[color:var(--reg-err-bd)] text-white")}><X className="size-3 stroke-[3.2]" /></span>
  if (tone === "warn") return <span aria-hidden className={cn(base, "border-2 border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)] text-[11px] font-bold leading-none")}>!</span>
  if (tone === "run") return <span aria-hidden className={cn(base, "text-[color:var(--reg-run-fg)]")}><Loader2 className="size-4 animate-spin" /></span>
  return <span aria-hidden className={cn(base, "border-2 border-border bg-card")} />
}

/** 검사 줄들(상태 표시 + 이름 + 낱말 + 글). 데이터셋 · 모델 카드가 같은 모양으로 쓴다. */
export function CheckLines({ groupKey, lines, below }: { groupKey: ValidationGroup["key"]; lines: CheckLine[]; /** 줄 이름 → 그 줄 아래에 붙일 것 */ below?: Partial<Record<string, React.ReactNode>> }) {
  return (
    <ul className="flex list-none flex-col gap-1.5 p-0">
      {lines.map((l) => (
        <Fragment key={l.key}>
        <li
          data-testid={`validation-line-${groupKey}-${l.key}`}
          data-tone={l.tone}
          className={cn("flex items-start gap-2.5 rounded-lg px-3 py-2 text-[14.5px]", l.tone === "warn" ? "bg-[color:var(--reg-warn-bg)]" : l.tone === "err" ? "bg-[color:var(--reg-err-bg)]" : "bg-card")}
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
        {below?.[l.key] ? <li>{below[l.key]}</li> : null}
        </Fragment>
      ))}
    </ul>
  )
}
