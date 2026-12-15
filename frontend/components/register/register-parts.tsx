// 등록 화면(0121 시안)의 겉모습 부품. 상태 · 로직은 모르고, 색은 colors.css 의 --reg-* 토큰만 쓴다.
import { Check, CircleAlert, Info, Loader2, X } from "lucide-react"
import type { HTMLAttributes, ReactNode } from "react"

import { cn } from "@/lib/utils"

export type Tone = "wait" | "run" | "ok" | "err" | "warn"

const PILL_TONE: Record<Tone, string> = {
  wait: "border-[color:var(--reg-wait-bd)] bg-[color:var(--reg-wait-bg)] text-[color:var(--reg-wait-fg)]",
  run: "border-[color:var(--reg-run-bd)] bg-[color:var(--reg-run-bg)] text-[color:var(--reg-run-fg)]",
  ok: "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bg)] text-[color:var(--reg-ok-fg)]",
  err: "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bg)] text-[color:var(--reg-err-fg)]",
  warn: "border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)]",
}

/** 상태 배지. 색만이 아니라 아이콘 · 글자로도 구별된다(빈 칸 = 아이콘 없음). */
export function StatePill({ tone, spin, className, children }: { tone: Tone; spin?: boolean; className?: string; children: ReactNode }) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border-[1.5px] px-2.5 py-0.5 text-[13px] font-semibold",
        PILL_TONE[tone],
        className,
      )}
    >
      {spin && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {!spin && tone === "ok" && <Check className="size-3.5 stroke-[2.6]" aria-hidden />}
      {!spin && tone === "err" && <X className="size-3.5 stroke-[2.6]" aria-hidden />}
      {children}
    </span>
  )
}

/** 필수 · 선택 표. 화면 읽기 프로그램에는 예전과 같은 「(필수)」 「(선택)」 로 읽힌다. */
export function RequiredTag({ optional }: { optional?: boolean }) {
  const word = optional ? "선택" : "필수"
  return (
    <>
      {/* 읽기용 글자가 먼저다: 라벨 글자가 「모델 이름 (필수)」 로 이어져야 getByLabel 이 예전과 같이 찾는다 */}
      <span className="sr-only"> ({word})</span>
      <span
        aria-hidden
        className={cn(
          "rounded-[5px] border px-1.5 text-xs font-bold leading-[19px]",
          optional
            ? "border-[color:var(--reg-wait-bd)] bg-[color:var(--reg-wait-bg)] text-[color:var(--reg-wait-fg)]"
            : "border-[color:var(--reg-req-bd)] bg-[color:var(--reg-err-bg)] text-[color:var(--reg-req-fg)]",
        )}
      >
        {word}
      </span>
    </>
  )
}

export type StepState = "todo" | "cur" | "done"

/** 맨 위 1 → 2 → 3 단계 줄. 지금 단계 파랑 · 끝난 단계 초록 체크. */
export function StepBar({ steps }: { steps: { label: string; state: StepState }[] }) {
  return (
    <ol className="my-5 flex list-none p-0" aria-label="등록 단계" data-testid="reg-steps">
      {steps.map((s, i) => (
        <li
          key={s.label}
          aria-current={s.state === "cur" ? "step" : undefined}
          className={cn(
            "relative flex flex-1 items-center gap-2.5 text-[14.5px] font-semibold",
            s.state === "todo" ? "text-muted-foreground" : "text-foreground",
            i < steps.length - 1 && "after:mx-3.5 after:h-0.5 after:flex-1 after:bg-border after:opacity-55 after:content-['']",
          )}
        >
          <span
            className={cn(
              "flex size-[30px] flex-none items-center justify-center rounded-full border-2 text-sm",
              s.state === "todo" && "border-border bg-card text-muted-foreground",
              s.state === "cur" && "border-primary bg-primary text-primary-foreground",
              s.state === "done" && "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bd)] text-white",
            )}
          >
            {s.state === "done" ? <Check className="size-4 stroke-[3]" aria-hidden /> : i + 1}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  )
}

/** 단계 상자: 흰 카드 + 진한 테두리 + 번호 · 제목 · 오른쪽 상태 배지. */
export function StepCard({
  n,
  title,
  mark = "n",
  status,
  className,
  children,
}: {
  n: number
  title: string
  mark?: "n" | "ok" | "err"
  status?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "rounded-[14px] border-[1.5px] border-border bg-card shadow-[0_1px_2px_#1b223014,0_4px_12px_#1b22300d]",
        className,
      )}
    >
      <header className="flex items-center gap-3 border-b border-[color:var(--reg-divider)] px-5 py-4">
        <span
          aria-hidden
          className={cn(
            "flex size-7 flex-none items-center justify-center rounded-full text-sm font-bold text-white",
            mark === "n" && "bg-primary text-primary-foreground",
            mark === "ok" && "bg-[color:var(--reg-ok-bd)]",
            mark === "err" && "bg-[color:var(--reg-err-bd)]",
          )}
        >
          {mark === "ok" ? <Check className="size-[15px] stroke-[3]" /> : mark === "err" ? <X className="size-[15px] stroke-[3]" /> : n}
        </span>
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {status && <span className="ml-auto">{status}</span>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

/** 끝난 1 · 2 단계를 한 줄로 줄여 보이는 요약. */
export function SumRow({ stepLabel, k, v, note, first }: { stepLabel: string; k: string; v: string; note?: string; first?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 px-5 py-3.5", !first && "border-t border-[color:var(--reg-divider)]")}>
      <StatePill tone="ok">{stepLabel}</StatePill>
      <span className="min-w-[120px] font-semibold">{k}</span>
      <span className="min-w-0 flex-1 break-all text-muted-foreground">{v}</span>
      {note && <span className="text-[13.5px] text-muted-foreground">{note}</span>}
    </div>
  )
}

const NOTICE_TONE = {
  err: "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bg)] text-[color:var(--reg-err-fg)]",
  ok: "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bg)] text-[color:var(--reg-ok-fg)]",
} as const

/** 안내 · 오류 상자. 제목(굵게) + 본문. 오류는 role=alert. */
export function Notice({
  tone,
  title,
  className,
  children,
  ...rest
}: { tone: "err" | "ok"; title: string; className?: string; children?: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const Icon = tone === "err" ? CircleAlert : Check
  return (
    <div
      role={tone === "err" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-xl border-[1.5px] px-4 py-3.5 text-sm", NOTICE_TONE[tone], className)}
      {...rest}
    >
      <Icon className="mt-px size-[22px] flex-none" aria-hidden />
      <div className="min-w-0 flex-1">
        <b className="block text-[15.5px]">{title}</b>
        {children}
      </div>
    </div>
  )
}

/** 「등록」 단추 밑 한 줄. 왜 못 누르는지(info) · 눌러도 되는지(go) 를 글로 알려 준다. */
export function ReasonLine({ go, children }: { go?: boolean; children: ReactNode }) {
  const Icon = go ? Check : Info
  return (
    <p
      data-testid="reg-reason"
      className={cn(
        "mt-3.5 flex items-start gap-2 rounded-[10px] border-[1.5px] px-3.5 py-2.5 text-[14.5px] font-medium",
        go
          ? "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bg)] text-[color:var(--reg-ok-fg)]"
          : "border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)]",
      )}
    >
      <Icon className="mt-0.5 size-[18px] flex-none" aria-hidden />
      <span>{children}</span>
    </p>
  )
}
