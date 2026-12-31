"use client"

import { Check, Loader2, X } from "lucide-react"

import { EngineLogFold } from "@/components/works/engine-log"
import type { RunView } from "@/lib/works/table-infer/run"
import { isRunning } from "@/lib/works/table-infer/run"
import { secondsText, stepLineText } from "@/lib/works/table-infer/run-log"
import { stepText, tookSeconds } from "@/lib/works/table-infer/wake-steps"

/** 바로 답받는 추론은 엔진이 줄을 남기지 않는다 — 우리가 잰 단계 시각뿐이다. */
export const NO_ENGINE_LOG = "바로 답받는 추론은 단계별 시각만 보여요"

const PHASE_WORD: Record<RunView["phase"], string> = {
  idle: "",
  waking: "모델을 켜는 중",
  sending: "입력을 보내는 중",
  job: "큰 추론을 돌리는 중",
  done: "완료",
  failed: "멈춤",
}

/**
 * 「추론 진행」 자리. 이번 추론에서 재 둔 것만 그린다: 단계마다 상태와 걸린 시간, 지금까지 지난 시간,
 * 엔진이 알려 준 서빙 상태 바뀜, 큰 추론의 줄 수. 예상 시간은 출처가 줄 때만 그리고, 없으면 줄 자체가 없다.
 * now 는 돌고 있는 동안 포트가 1초마다 갱신해 주는 시각(ms)이다. 이 파일에는 타이머가 없다.
 */
export function TableRunProgress({ view, now, expectedSeconds }: { view: RunView; now: number | null; expectedSeconds: number | null }) {
  const running = isRunning(view)
  const elapsed = view.startedAt === null ? null : (view.finishedAt ?? now ?? view.startedAt) - view.startedAt
  return (
    <section aria-label="추론 진행" aria-live="polite" className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">추론 진행</h3>
        {view.phase !== "idle" ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            {running ? <Loader2 aria-hidden className="size-4 animate-spin text-primary" /> : null}
            {view.phase === "waking" && view.serving === "sleeping" ? "모델이 꺼지면 다시 켜려고 기다리는 중" : PHASE_WORD[view.phase]}
            {elapsed !== null ? <span className="tabular-nums">· {running ? "경과" : "전체"} {secondsText(elapsed)}</span> : null}
          </span>
        ) : null}
      </div>

      {/* 누르지 않았는데도 켜지거나 꺼지는 중일 수 있다(화면을 다시 열었거나 끄기를 누른 뒤). */}
      {!running && !view.error && (view.serving === "waking" || view.serving === "sleeping") ? (
        <p role="status" className="inline-flex items-center gap-1.5">
          <Loader2 aria-hidden className="size-4 animate-spin text-primary" />
          {view.serving === "waking" ? "모델을 켜는 중이에요" : "모델을 끄는 중이에요"}
        </p>
      ) : null}

      {expectedSeconds !== null ? <p className="text-muted-foreground">켜는 데 보통 {expectedSeconds}초쯤 걸려요</p> : null}

      {view.log.length ? (
        <ol aria-label="단계 기록" className="flex flex-col gap-1.5">
          {view.log.map((step) => (
            <li key={step.id} className="flex items-center gap-2">
              {step.status === "done" ? (
                <Check aria-hidden className="size-4 text-success" />
              ) : step.status === "failed" ? (
                <X aria-hidden className="size-4 text-destructive" />
              ) : (
                <Loader2 aria-hidden className="size-4 animate-spin text-primary" />
              )}
              <span className={step.status === "failed" ? "text-destructive" : "text-foreground"}>{stepLineText(step, now)}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {view.steps.length ? (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">엔진이 알려 준 모델 상태</p>
          <ol aria-label="상태 기록" className="flex flex-col gap-1 font-mono text-xs tabular-nums text-muted-foreground">
            {view.steps.map((step, i) => (
              <li key={`${i}:${step.state}`} data-error-code={step.errorCode ?? undefined}>{stepText(step, tookSeconds(view.steps, i))}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {view.job && typeof view.job.processed === "number" && typeof view.job.total === "number" ? (
        <p className="tabular-nums">
          큰 추론 {view.job.processed}/{view.job.total}줄
        </p>
      ) : null}

      {view.job && view.jobLogs !== undefined ? <EngineLogFold logs={view.jobLogs} kind="inference" live={running} /> : null}
      {!view.job && view.log.length > 0 && !running ? <p className="text-xs text-muted-foreground">{NO_ENGINE_LOG}</p> : null}
    </section>
  )
}
