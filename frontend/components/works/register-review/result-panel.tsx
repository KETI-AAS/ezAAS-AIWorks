// 등록 결과. 4단계 「자산 검증」 과 결과 주소(/register/result/번호)가 같이 그린다 — 훅이 없어 서버에서도 그려진다.
import { AlertTriangle, Check, CheckCircle2, Clock, ExternalLink, Eye, RotateCcw, ChevronRight } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"

import { PrepFailureCard, type ReprepareState } from "@/components/works/register-review/prep-failure-card"
import { PrepStrip, usePacedStrip } from "@/components/works/register-review/prep-strip"
import { NextAction } from "@/components/works/primitives"
import { cn } from "@/lib/utils"
import type { RegistrationView } from "@/lib/data-source/contract"
import type { MissingKey } from "@/lib/register/draft"
import type { LiveInfo } from "@/lib/register/prep-watch"
import { resultView, type ResultState, type ResultView } from "@/lib/register/result-view"

type Props = {
  view: RegistrationView
  /** 「파일 바꿔 다시 등록」. 없으면(결과 주소) 등록 화면으로 가는 링크가 된다. */
  onReplace?: () => void
  /** 「다른 자산 등록」. 없으면 등록 화면으로 가는 링크가 된다. */
  onAgain?: () => void
  /** 4단계에서 이 결과의 주소. 결과 주소 화면에서는 없다. */
  address?: string
  /** 엔진이 지금 말하는 것(준비 잡 · 판정 · 로그 출처). 없으면 지켜보지 않는 화면이다(견본). */
  live?: LiveInfo
  /** 「고치러 가기」: 4단계 안에서는 2단계의 그 칸으로. 없으면 등록 화면으로 가는 링크가 된다. */
  onFix?: (field: MissingKey) => void
  /** 「다시 준비」(일시 원인일 때만 서는 단추). 없으면 단추가 없다. */
  onReprepare?: () => void
  reprepare?: ReprepareState
  /** 준비 로그 칸(지켜보는 쪽이 만든다). */
  logs?: ReactNode
  /** 지켜보는 화면(LiveResult)이면 단계 띠를 한 칸씩 따라 그린다 */
  pace?: boolean
}

const ICON = { preparing: Clock, ready: CheckCircle2, conflict: AlertTriangle, blocked: AlertTriangle, failed: AlertTriangle, review: Eye }
const ICON_TONE: Record<ResultState, string> = { preparing: "text-primary", ready: "text-success", conflict: "text-destructive", blocked: "text-warning-foreground", failed: "text-destructive", review: "text-warning-foreground" }
const CARD_TONE: Record<ResultState, string> = { preparing: "bg-card ring-1 ring-border", ready: "bg-success/10", conflict: "bg-card ring-1 ring-destructive/40", blocked: "bg-card ring-1 ring-border", failed: "bg-card ring-1 ring-destructive/40", review: "bg-warning/15" }

const quiet = "inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10"
const solid = "inline-flex items-center gap-2 self-start rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90"

export function ResultPanel({ view, onReplace, onAgain, address, live, onFix, onReprepare, reprepare, logs, pace = false }: Props) {
  const full = resultView(view, live)
  const paced = usePacedStrip(full.strip, pace)
  // 띠가 엔진이 말한 자리까지 따라오기 전에는 끝난 글(멈춤 · 성공)을 보이지 않고 「준비 중」 으로 둔다.
  const holding = !paced.caughtUp && live?.job ? resultView(view, { ...live, job: { ...live.job, status: "running", error: null } }) : null
  const r = holding ? { ...holding, strip: paced.strip } : { ...full, strip: paced.strip }
  const Icon = ICON[r.state]
  // 새 등록이 이미 대신한 버전에서는 다시 등록하라고 권하지 않는다.
  const offerReplace = view.supersededBy === null && (r.state === "conflict" || r.state === "blocked" || r.state === "failed")
  return (
    <div data-result-state={r.state} className="flex min-w-0 flex-col gap-6" aria-live="polite">
      {view.supersededBy !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning/15 px-4 py-3 text-[15px]">
          <span className="font-semibold">이 버전은 새 등록이 대신했어요.</span>
          <Link href={`/register/result/${view.supersededBy}`} className={quiet}>
            새 결과 보기
          </Link>
        </div>
      ) : null}

      <div className="flex items-center gap-3 rounded-xl bg-success/10 px-4 py-3 text-[15px]">
        <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
        <span>
          <span className="font-semibold">등록 완료</span>
          {view.supersedes !== null ? <span className="text-muted-foreground"> · 앞서 등록한 버전 {view.supersedes}을 이 등록이 대신했어요</span> : null}
        </span>
      </div>

      <div className={cn("flex flex-col gap-5 rounded-2xl p-6 md:p-8", CARD_TONE[r.state])}>
        <div className="flex items-start gap-4">
          <Icon aria-hidden className={cn("mt-1 size-7 shrink-0", ICON_TONE[r.state])} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <h3 className="text-2xl font-bold text-balance">{r.title}</h3>
            <p className="text-[15px] leading-relaxed text-pretty">{r.detail}</p>
          </div>
        </div>

        {r.strip ? <PrepStrip strip={r.strip} queue={r.queue} running={r.phase === "running"} /> : null}

        {r.outputCheck ? (
          <p data-output-check className="rounded-lg bg-warning/15 px-3 py-2 text-[15px] leading-relaxed">
            <span className="font-semibold">출력 확인 (Output check) 확인 필요 — </span>
            {r.outputCheck}
          </p>
        ) : null}

        {r.failure ? <PrepFailureCard failure={r.failure} engineDetail={r.engineDetail} onFix={onFix} onPickOther={onAgain} onReprepare={onReprepare} reprepare={reprepare} /> : null}

        {r.conflicts.length > 0 ? <Conflicts rows={r.conflicts} /> : null}

        {r.missingItems.length > 0 ? (
          <section aria-label="아직 모자란 것" className="flex flex-col gap-2">
            <h4 className="text-base font-semibold">아직 모자란 것</h4>
            <ul className="flex flex-col gap-1.5">
              {r.missingItems.map((line) => (
                <li key={line} className="rounded-lg bg-muted/40 px-3 py-2 text-[15px]">
                  {line}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {r.todo.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {r.todo.map((line) => (
              <li key={line} className="rounded-lg bg-muted/40 px-3 py-2 text-[15px]">
                {line}
              </li>
            ))}
          </ul>
        ) : null}

        {offerReplace ? (
          onReplace ? (
            <button type="button" onClick={onReplace} className={solid}>
              <RotateCcw aria-hidden className="size-4" /> 파일 바꿔 다시 등록
            </button>
          ) : (
            <Link href="/register" className={solid}>
              <RotateCcw aria-hidden className="size-4" /> 파일 바꿔 다시 등록
            </Link>
          )
        ) : null}
      </div>

      {logs}

      <dl className="grid gap-x-8 gap-y-3 rounded-2xl bg-card p-6 ring-1 ring-border sm:grid-cols-[max-content_minmax(0,1fr)] md:p-8">
        {r.facts.map((fact) => (
          <div key={fact.label} className="contents">
            <dt className="text-sm text-muted-foreground">{fact.label}</dt>
            <dd className="break-words text-[15px] font-medium leading-relaxed">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {r.state === "ready" ? <NextAction title="등록된 AI 자산들을 찾아보세요" primary={{ href: "/pairs", label: "AI 찾아보기" }} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        {onAgain ? (
          <button type="button" onClick={onAgain} className={quiet}>
            다른 자산 등록
          </button>
        ) : (
          <Link href="/register" className={quiet}>
            다른 자산 등록
          </Link>
        )}
        {address ? (
          <a href={address} target="_blank" rel="noopener" className={quiet}>
            <ExternalLink aria-hidden className="size-4" /> 이 결과를 주소로 열기
          </a>
        ) : null}
      </div>

      {view.note ? <p className="text-sm text-muted-foreground">{view.note}</p> : null}
    </div>
  )
}

export function Conflicts({ rows, defaultOpen = true }: { rows: ResultView["conflicts"]; defaultOpen?: boolean }) {
  return (
    // 열고 닫기(사람 12-23). 값이 다른 줄이 있다는 뜻이라 처음에는 열어 둔다
    <details open={defaultOpen} aria-label="AAS 값 비교" className="group flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
        AAS 값 비교
        <span className="text-sm font-normal text-muted-foreground">— 다른 값 {rows.length}개</span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
          <caption className="sr-only">AAS와 첨부 파일의 값이 다른 항목</caption>
          <thead className="bg-muted/60 text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="w-[20%] px-4 py-3 font-semibold">항목</th>
              <th scope="col" className="w-[27%] px-4 py-3 font-semibold">AAS</th>
              <th scope="col" className="w-[33%] px-4 py-3 font-semibold">첨부파일 값</th>
              <th scope="col" className="w-[20%] px-4 py-3 font-semibold">수정</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.item}-${i}`} className="border-t border-border">
                <th scope="row" className="px-4 py-3 font-semibold">{row.item}</th>
                <td className="px-3 py-2.5"><div className="rounded-lg border border-border bg-card px-3 py-2.5 font-medium">{row.aas}</div></td>
                <td className="px-3 py-2.5"><div className="rounded-lg border border-border bg-card px-3 py-2.5 font-medium">{row.actual}</div></td>
                <td className="px-4 py-3">
                  <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">
                    <Check aria-hidden className="size-4" /> 수정하기
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">값을 고쳐 저장하는 길은 아직 없어요. 파일을 바꿔 다시 등록해 주세요.</p>
      </div>
    </details>
  )
}
