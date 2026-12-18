"use client"

import { cn } from "@/lib/utils"
import type { MissingKey } from "@/lib/register/draft"
import { remainingRows, SECTION_SHORT, type RemainingRow } from "@/lib/register/step-sections"
import type { Status } from "@/lib/register/status-items"

import { fieldId } from "./fields"

/** 칸 열쇠들 중 화면에 보이는 첫 칸으로 옮겨 초점을 둔다. 숨은 단계 안의 칸은 건너뛴다 — 단계를 먼저 연 뒤 부른다. */
export function jumpTo(scope: number, keys: MissingKey[]) {
  for (const key of keys) {
    const el = document.getElementById(fieldId(scope, key))
    if (!el || el.closest("[hidden]")) continue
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

const ALL_DONE = "모든 필수 항목을 채웠어요"

function NextButton({ ready, onNext }: { ready: boolean; onNext: () => void }) {
  return (
    <button
      type="button"
      onClick={onNext}
      aria-disabled={!ready}
      className={cn("h-12 w-full rounded-lg px-6 text-base font-semibold", ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground hover:bg-muted/80")}
    >
      다음: 등록 내용 확인하기 →
    </button>
  )
}

/** 줄은 이름 · 단계 이름 · 「이동」 만 보인다(풀이 줄은 두지 않는다). 까닭은 이름에 마우스를 올리면 뜬다. warning 이면 필수가 아닌 알림 줄(노랑). */
function Row({ row, attempted, onGo, warning = false }: { row: RemainingRow; attempted: boolean; onGo: (row: RemainingRow) => void; warning?: boolean }) {
  return (
    <li data-remaining-row={warning ? undefined : row.section} data-warning-row={warning ? row.section : undefined} className="flex items-start gap-3 py-2.5">
      <span aria-hidden className={cn("mt-1 size-3.5 shrink-0 rounded-full border-2", warning ? "border-warning bg-warning/30" : attempted ? "border-destructive" : "border-border")} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p title={row.message ?? undefined} className={cn("text-[15px] font-semibold", !warning && attempted && "text-destructive")}>
          {row.label}
          <span className="ml-2 text-xs font-medium text-muted-foreground">{SECTION_SHORT[row.section]}</span>
        </p>
      </div>
      <button type="button" onClick={() => onGo(row)} className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-primary hover:bg-primary/10">
        이동 →<span className="sr-only"> {row.label}</span>
      </button>
    </li>
  )
}

type PanelProps = { status: Status; attempted: boolean; onGo: (row: RemainingRow) => void; onNext: () => void; className?: string; /** 필수는 아니지만 알릴 줄(노랑) */ warnings?: RemainingRow[] }

/** 오른쪽 「남은 입력 항목 (Remaining)」: 안 된 필수 줄만. 「이동」 은 그 단계를 열고 칸으로 간다. 넓은 화면에서만 옆에 붙는다. */
export function RemainingPanel({ status, attempted, onGo, onNext, className, warnings = [] }: PanelProps) {
  const rows = remainingRows(status)
  return (
    <aside aria-label="남은 입력 항목" className={cn("flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-muted-foreground">남은 입력 항목 (Remaining)</p>
        <p className="text-xl font-bold tabular-nums" aria-live="polite">
          필수 {status.done}/{status.total} 완료
        </p>
        <Progress done={status.done} total={status.total} />
      </div>
      {rows.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((row) => (
            <Row key={row.id} row={row} attempted={attempted} onGo={onGo} />
          ))}
        </ul>
      ) : (
        <p data-all-done className="text-[15px] font-semibold text-success">
          {ALL_DONE}
        </p>
      )}
      {warnings.length ? (
        <ul aria-label="확인할 것" data-warning-rows className="flex flex-col divide-y divide-border border-t border-border">
          {warnings.map((row) => (
            <Row key={row.id} row={row} attempted={false} warning onGo={onGo} />
          ))}
        </ul>
      ) : null}
      {rows.length === 0 ? (
        <div className="border-t border-border pt-4">
          <NextButton ready={status.ready} onNext={onNext} />
        </div>
      ) : null}
    </aside>
  )
}

/** 좁은 화면: 위에 한 줄 진행 + 남은 항목 단추. 다 됐으면 「다음」 도 여기 있다(맨 끝 단계가 접혀 있을 수 있어서). */
export function RemainingStrip({ status, attempted, onGo, onNext, className, warnings = [] }: PanelProps) {
  const rows = remainingRows(status)
  return (
    <div data-remaining-strip className={cn("flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold tabular-nums">
          필수 {status.done}/{status.total} 완료
        </p>
        <span className={cn("text-sm font-medium", status.ready ? "text-success" : "text-muted-foreground")}>{status.ready ? ALL_DONE : `${rows.length}개 남음`}</span>
      </div>
      <Progress done={status.done} total={status.total} />
      {rows.length ? (
        <ul aria-label="남은 항목" className="flex flex-wrap gap-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => onGo(row)} className={cn("rounded-full border px-3 py-1 text-sm font-medium hover:bg-muted", attempted ? "border-destructive/50 text-destructive" : "border-border")}>
                {SECTION_SHORT[row.section].slice(2)} · {row.label} 이동 →
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <NextButton ready={status.ready} onNext={onNext} />
      )}
      {warnings.length ? (
        <ul aria-label="확인할 것" data-warning-rows className="flex flex-wrap gap-2">
          {warnings.map((row) => (
            <li key={row.id}>
              <button type="button" title={row.message ?? undefined} onClick={() => onGo(row)} className="rounded-full border border-warning/60 bg-warning/10 px-3 py-1 text-sm font-medium hover:bg-warning/20">
                {row.label} 이동 →
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
