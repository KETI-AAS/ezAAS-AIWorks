"use client"

import { Boxes, Check, Database, Eye } from "lucide-react"

import { cn } from "@/lib/utils"
import type { MissingKey } from "@/lib/register/draft"
import type { Status } from "@/lib/register/status-items"

import { fieldId } from "./fields"

const ICON = { model: Boxes, dataset: Database, pair: Eye }

/** 칸 열쇠들 중 화면에 있는 첫 칸으로 옮겨 초점을 둔다. */
export function jumpTo(scope: number, keys: MissingKey[]) {
  for (const key of keys) {
    const el = document.getElementById(fieldId(scope, key))
    if (!el) continue
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.focus({ preventScroll: true })
    return
  }
}

function Progress({ done, total }: { done: number; total: number }) {
  const full = total > 0 && done === total
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="필수 항목 진행">
      <div className={cn("h-full rounded-full transition-all", full ? "bg-success" : "bg-primary")} style={{ width: `${Math.max(total ? (done / total) * 100 : 0, 4)}%` }} />
    </div>
  )
}

/** 오른쪽 「작성 현황」: 필수 줄마다 체크, 누르면 그 칸으로, 맨 아래 「다음」. 넓은 화면에서만 옆에 붙는다. */
export function StatusPanel({ scope, status, attempted, onNext, className }: { scope: number; status: Status; attempted: boolean; onNext: () => void; className?: string }) {
  return (
    <aside aria-label="작성 현황" className={cn("flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-muted-foreground">작성 현황</p>
        <p className="text-xl font-bold tabular-nums" aria-live="polite">
          필수 항목 {status.done}/{status.total}개 완료
        </p>
        <Progress done={status.done} total={status.total} />
      </div>

      <div className="flex flex-col gap-5">
        {status.groups.map((g) => {
          const Icon = ICON[g.group]
          return (
            <div key={g.group} className="flex flex-col gap-1.5">
              <p className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  {g.title}
                </span>
                <span className={cn("tabular-nums", g.done === g.total ? "text-success" : "text-muted-foreground")}>
                  {g.done}/{g.total}
                </span>
              </p>
              <ul className="flex flex-col">
                {g.items.map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={() => jumpTo(scope, item.jump)}
                      title={item.message ?? undefined}
                      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] hover:bg-muted"
                    >
                      {item.done ? (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                          <Check aria-hidden className="size-3" />
                        </span>
                      ) : (
                        <span aria-hidden className={cn("size-5 shrink-0 rounded-full border-2", attempted ? "border-destructive" : "border-border")} />
                      )}
                      <span className={cn("min-w-0 truncate", item.done ? "text-muted-foreground" : "font-medium", !item.done && attempted && "text-destructive")}>{item.label}</span>
                      <span className="sr-only">{item.done ? " 완료" : " 남음"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      <div className="border-t border-border pt-5">
        <button
          type="button"
          onClick={onNext}
          aria-disabled={!status.ready}
          className={cn("h-12 w-full rounded-lg px-6 text-base font-semibold", status.ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground hover:bg-muted/80")}
        >
          다음: 등록 내용 확인하기 →
        </button>
      </div>
    </aside>
  )
}

/** 좁은 화면: 위에 한 줄 진행 + 남은 칸 단추. */
export function StatusStrip({ scope, status, attempted, className }: { scope: number; status: Status; attempted: boolean; className?: string }) {
  const left = status.groups.flatMap((g) => g.items.filter((i) => !i.done).map((i) => ({ ...i, name: `${g.title.replace(" 정보", "")} · ${i.label}` })))
  return (
    <div className={cn("flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold tabular-nums">
          필수 항목 {status.done}/{status.total}개 완료
        </p>
        <span className={cn("text-sm font-medium", status.ready ? "text-success" : "text-muted-foreground")}>{status.ready ? "검토할 수 있어요" : `${left.length}개 남음`}</span>
      </div>
      <Progress done={status.done} total={status.total} />
      {left.length ? (
        <ul aria-label="남은 항목" className="flex flex-wrap gap-2">
          {left.map((m) => (
            <li key={m.name}>
              <button type="button" onClick={() => jumpTo(scope, m.jump)} className={cn("rounded-full border px-3 py-1 text-sm font-medium hover:bg-muted", attempted ? "border-destructive/50 text-destructive" : "border-border")}>
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
