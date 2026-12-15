"use client"

import { Check } from "lucide-react"

import type { CheckKey, Checklist } from "@/lib/register/completion"
import { cn } from "@/lib/utils"

// ver2 완성 패널(StatusPanel · CompletionStrip)의 겉모양. 칸 목록과 n/m 은 lib/register/completion 이 「등록」 단추를 막는 판정과 같은 조건으로 센다.
// 넓은 화면(xl 이상)은 오른쪽에 붙어 따라오는 패널, 좁은 화면은 위의 띠 한 줄이다.

function Bar({ done, total }: { done: number; total: number }) {
  const ready = total > 0 && done === total
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label="필수 항목 진행"
    >
      <div className={cn("h-full rounded-full transition-all", ready ? "bg-success" : "bg-primary")} style={{ width: `${total > 0 ? Math.max((done / total) * 100, 3) : 0}%` }} />
    </div>
  )
}

const SHORT = 3

function remainingText(list: Checklist): string {
  if (list.ready) return "모두 채웠습니다 — 3 단계에서 등록할 수 있습니다"
  const names = list.missing.slice(0, SHORT).map((m) => m.label)
  const rest = list.missing.length - names.length
  return `${list.missing.length}개를 더 채우면 등록할 수 있습니다: ${names.join(", ")}${rest > 0 ? ` 외 ${rest}개` : ""}`
}

export function CompletionPanel({
  list,
  canJumpModel,
  onJump,
  className,
}: {
  list: Checklist
  // 모델 정보 칸으로 갈 수 있는가(데이터셋 정보가 차야 모델 정보가 열린다). 데이터셋 칸은 늘 갈 수 있다.
  canJumpModel: boolean
  onJump: (key: CheckKey) => void
  className?: string
}) {
  return (
    <aside
      aria-label="등록 준비 현황"
      data-testid="completion-panel"
      data-ready={list.ready ? "true" : "false"}
      className={cn("hidden flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border xl:flex", className)}
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-muted-foreground">등록 준비</p>
        <p className="text-xl font-bold tabular-nums" aria-live="polite" data-testid="completion-count">
          필수 {list.done}/{list.total} 완료
        </p>
        <Bar done={list.done} total={list.total} />
      </div>

      <ul className="flex flex-col" aria-label="필수 칸">
        {list.items.map((it) => {
          const blocked = it.where === "model" && !canJumpModel
          return (
            <li key={it.key}>
              <button
                type="button"
                data-testid={`completion-item-${it.key}`}
                data-done={it.done ? "true" : "false"}
                aria-disabled={blocked || undefined}
                title={blocked ? "데이터셋 정보를 먼저 채우면 갈 수 있습니다" : undefined}
                onClick={() => {
                  if (!blocked) onJump(it.key)
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  blocked ? "cursor-not-allowed opacity-70" : "hover:bg-muted",
                )}
              >
                {it.done ? (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                    <Check aria-hidden className="size-3" />
                  </span>
                ) : (
                  <span aria-hidden className="size-5 shrink-0 rounded-full border-2 border-border" />
                )}
                <span className={cn("min-w-0 truncate", it.done ? "text-muted-foreground" : "font-medium text-foreground")}>{it.label}</span>
                <span className="sr-only">{it.done ? " 완료" : " 남음"}</span>
              </button>
            </li>
          )
        })}
      </ul>

      <p role="status" className="text-sm leading-relaxed text-muted-foreground" data-testid="completion-remaining">
        {remainingText(list)}
      </p>
      {!canJumpModel && !list.ready && list.missing.some((m) => m.where === "model") && (
        <p className="text-xs text-muted-foreground">모델 정보 칸은 데이터셋 정보를 채우면 열립니다.</p>
      )}
    </aside>
  )
}

export function CompletionStrip({ list, className }: { list: Checklist; className?: string }) {
  return (
    <div
      data-testid="completion-strip"
      data-ready={list.ready ? "true" : "false"}
      className={cn("flex flex-col gap-2 rounded-xl bg-card px-4 py-3 ring-1 ring-border xl:hidden", className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-base font-bold tabular-nums" aria-live="polite">
          필수 {list.done}/{list.total} 완료
        </p>
        <span className={cn("min-w-0 truncate text-sm font-medium", list.ready ? "text-success" : "text-muted-foreground")}>
          {list.ready ? "등록할 수 있습니다" : `${list.missing.length}개 남음 · ${list.missing[0].label}`}
        </span>
      </div>
      <Bar done={list.done} total={list.total} />
    </div>
  )
}
