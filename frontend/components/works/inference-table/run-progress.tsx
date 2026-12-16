"use client"

import { Check, Loader2 } from "lucide-react"

import type { RunView } from "@/lib/works/table-infer/run"
import { isRunning } from "@/lib/works/table-infer/run"
import { stepText, tookSeconds } from "@/lib/works/table-infer/wake-steps"

const PHASE_WORD: Record<RunView["phase"], string> = {
  idle: "",
  waking: "모델을 켜는 중",
  sending: "입력을 보내는 중",
  job: "큰 추론을 돌리는 중",
  done: "완료",
  failed: "멈춤",
}

/**
 * 「실행 진행」 자리. 들은 것만 그린다: 서빙 상태 바뀜(엔진 시각)과 큰 추론의 줄 수.
 * 켜는 단계 이름은 출처가 준 때만 그리고, 켜졌다고 들은 뒤에만 표시한다. 시간으로 넘기지 않는다.
 */
export function TableRunProgress({ view, stages, expectedSeconds }: { view: RunView; stages: string[] | null; expectedSeconds: number | null }) {
  const running = isRunning(view)
  const on = view.serving === "on"
  return (
    <section aria-label="실행 진행" aria-live="polite" className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">실행 진행</h3>
        {view.phase !== "idle" ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            {running ? <Loader2 aria-hidden className="size-4 animate-spin text-primary" /> : null}
            {PHASE_WORD[view.phase]}
          </span>
        ) : null}
      </div>

      <p className="text-muted-foreground">{expectedSeconds === null ? "예상 시간 아직 없음" : `켜는 데 보통 ${expectedSeconds}초쯤 걸려요`}</p>

      {stages ? (
        <ol aria-label="켜는 단계" className="flex flex-col gap-1.5">
          {stages.map((label) => (
            <li key={label} className="flex items-center gap-2">
              {on ? <Check aria-hidden className="size-4 text-success" /> : <span aria-hidden className="size-4 rounded-full border border-border" />}
              <span className={on ? "text-foreground" : "text-muted-foreground"}>{label}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">단계 기록 아직 없음</p>
      )}

      {view.steps.length ? (
        <ol aria-label="상태 기록" className="flex flex-col gap-1 border-t border-border pt-3 font-mono text-xs tabular-nums text-muted-foreground">
          {view.steps.map((step, i) => (
            <li key={`${i}:${step.state}`}>{stepText(step, tookSeconds(view.steps, i))}</li>
          ))}
        </ol>
      ) : null}

      {view.job && typeof view.job.processed === "number" && typeof view.job.total === "number" ? (
        <p className="tabular-nums">
          큰 추론 {view.job.processed}/{view.job.total}줄
        </p>
      ) : null}
    </section>
  )
}
