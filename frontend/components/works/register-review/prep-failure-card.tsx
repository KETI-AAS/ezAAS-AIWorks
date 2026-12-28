"use client"

// 추론 준비가 멈췄을 때의 안내 칸: 어느 단계에서 · 무엇이 문제인가 · 무엇을 하면 되나 + 「고치러 가기」 · 「다시 준비」.
// 엔진 코드 · 글은 접힌 「자세히」 안에만 둔다(열었을 때만 그린다).
import { AlertTriangle, RefreshCw } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import type { MissingKey } from "@/lib/register/draft"
import { NO_DETAIL_LINE, SAME_RESULT_LINE, type FailureView } from "@/lib/register/prep-failure"
import { REPREPARE_LABEL } from "@/lib/register/reprepare"
import type { ResultView } from "@/lib/register/result-view"

const quiet = "inline-flex items-center gap-1.5 self-start rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10"
const solid = "inline-flex items-center gap-2 self-start rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"

export type ReprepareState = { busy: boolean; error: string | null }

type Props = {
  failure: FailureView
  engineDetail: ResultView["engineDetail"]
  /** 「고치러 가기」: 4단계 안에서는 2단계의 그 칸으로. 없으면(결과 주소) 등록 화면으로 가는 링크가 된다. */
  onFix?: (field: MissingKey) => void
  /** 「다른 Instance 고르기」. 없으면 등록 화면으로 가는 링크가 된다. */
  onPickOther?: () => void
  /** 「다시 준비」. 없으면(견본 · 일시 원인 아님) 단추가 없다. */
  onReprepare?: () => void
  reprepare?: ReprepareState
}

const ROW = "grid gap-x-4 gap-y-0.5 sm:grid-cols-[9rem_minmax(0,1fr)]"

export function PrepFailureCard({ failure, engineDetail, onFix, onPickOther, onReprepare, reprepare }: Props) {
  const action = failure.action
  const showSame = !failure.transient && failure.stageIndex !== null
  return (
    <section aria-label="멈춘 곳과 할 일" data-prep-failure className="flex flex-col gap-4 rounded-xl bg-destructive/10 p-4">
      <h4 className="flex items-center gap-2 text-base font-semibold text-destructive">
        <AlertTriangle aria-hidden className="size-4" /> 어디서 왜 멈췄나
      </h4>
      <dl className="flex flex-col gap-3 text-[15px] leading-relaxed">
        <div className={ROW}>
          <dt className="text-sm font-semibold text-muted-foreground">멈춘 단계</dt>
          <dd className="font-medium">{failure.stage ?? "어느 단계인지는 AI 엔진이 알려 주지 않았어요."}</dd>
        </div>
        <div className={ROW}>
          <dt className="text-sm font-semibold text-muted-foreground">문제가 된 것</dt>
          <dd className="flex flex-col gap-1">
            {failure.subjects.length > 0 ? <span className="font-medium">{failure.subjects.join(" · ")}</span> : null}
            <span>{failure.problem}</span>
            {failure.reasons.length > 0 ? (
              <ul className="list-disc pl-5">
                {failure.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
            {failure.needsDetail ? <span className="text-sm text-muted-foreground">{NO_DETAIL_LINE}</span> : null}
          </dd>
        </div>
        {failure.logTail ? (
          <div className={ROW}>
            <dt className="text-sm font-semibold text-muted-foreground">로그 끝 줄 (Last log line)</dt>
            <dd data-prep-log-tail className="break-words rounded-md bg-card px-2 py-1 font-mono text-xs">{failure.logTail}</dd>
          </div>
        ) : null}
        <div className={ROW}>
          <dt className="text-sm font-semibold text-muted-foreground">할 일</dt>
          <dd className="flex flex-col gap-1">
            <span>{failure.todo}</span>
            {showSame ? <span className="text-sm text-muted-foreground">{SAME_RESULT_LINE}</span> : null}
          </dd>
        </div>
      </dl>

      {action || (failure.transient && onReprepare) ? (
        <div className="flex flex-wrap items-center gap-2">
          {action?.kind === "fix" ? (
            onFix ? (
              <button type="button" onClick={() => onFix(action.field)} className={quiet}>
                고치러 가기
              </button>
            ) : (
              <Link href="/register" className={quiet}>
                고치러 가기
              </Link>
            )
          ) : action?.kind === "pick" ? (
            onPickOther ? (
              <button type="button" onClick={onPickOther} className={quiet}>
                다른 Instance 고르기
              </button>
            ) : (
              <Link href="/register" className={quiet}>
                다른 Instance 고르기
              </Link>
            )
          ) : null}
          {failure.transient && onReprepare ? (
            <button type="button" disabled={reprepare?.busy} onClick={onReprepare} className={solid}>
              <RefreshCw aria-hidden className="size-4" /> {reprepare?.busy ? "다시 시작하고 있어요" : `${REPREPARE_LABEL} (Re-prepare)`}
            </button>
          ) : null}
        </div>
      ) : null}
      {reprepare?.error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {reprepare.error}
        </p>
      ) : null}

      {engineDetail && (engineDetail.code || engineDetail.message) ? <Fold code={engineDetail.code} message={engineDetail.message} /> : null}
    </section>
  )
}

// 접힌 「자세히」. 열었을 때만 안쪽을 그린다 — 코드가 닫힌 화면 어디에도(글 · 속성) 남지 않는다.
function Fold({ code, message }: { code: string | null; message: string | null }) {
  const [open, setOpen] = useState(false)
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
      <summary className="cursor-pointer font-semibold">자세히 (Details)</summary>
      {open ? (
        <dl className="mt-2 flex flex-col gap-1">
          {code ? (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">엔진이 준 코드</dt>
              <dd className="break-all font-mono text-xs">{code}</dd>
            </div>
          ) : null}
          {message ? (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">엔진이 준 글</dt>
              <dd className="break-words">{message}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </details>
  )
}
