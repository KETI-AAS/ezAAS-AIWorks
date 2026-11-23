"use client"

import { AlertTriangle, LoaderCircle } from "lucide-react"

import { useElapsedSeconds } from "@/components/inference/run-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { attemptWord, silentWord } from "@/lib/de/job-attempt"
import { successSuffix } from "@/lib/inference/provenance"
import { REMAINING_NOTE, remainingSeconds, remainingWord } from "@/lib/inference/remaining"
import { canCancel, progressOf, queueWord, statusWord, type RunState } from "@/lib/inference/run-machine"

const clock = (at: string) => {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? at : d.toLocaleTimeString("ko-KR", { hour12: false })
}

type Props = {
  state: Pick<RunState, "job" | "steps" | "startedAt" | "endedAt" | "cancelRequested" | "cancelError" | "readError" | "doneResultId" | "donePredictions" | "doneError" | "provenance">
  onCancel: () => void
  onRetry: () => void
}

// 큰 추론 한 건의 진행. 숫자는 DE 가 준 processed · total 뿐이다.
export function JobProgress({ state, onCancel, onRetry }: Props) {
  const { job } = state
  const seconds = useElapsedSeconds(state.startedAt, state.endedAt)
  if (!job) return null
  const prog = progressOf(job)
  // 남은 시간은 DE 가 주지 않는다. 실행 중일 때만, 화면이 센 값으로 한 줄 보인다.
  const left = prog && job.status === "running" ? remainingSeconds(prog.processed, prog.total, seconds) : null
  const active = !["succeeded", "failed", "canceled"].includes(job.status)
  const showCancel = canCancel(job.status) && !state.cancelRequested
  const queue = queueWord(job)
  const attempt = attemptWord(job.attempt, job.restarted)
  const silent = silentWord(job.status, job.silentSeconds)
  // 성공인데 출처가 real 이 아니면 그냥 성공으로 읽히지 않게 한다. 결과를 읽기 전(값 없음)에는 붙이지 않는다.
  const suffix = job.status === "succeeded" && state.provenance !== null ? successSuffix(state.provenance) : null

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4" data-testid="job-progress" data-status={job.status}>
      <div className="flex flex-wrap items-center gap-2">
        {active ? <LoaderCircle className="size-4 animate-spin text-primary" /> : null}
        <Badge variant="secondary" data-testid="job-status">
          {statusWord(job.status)}
          {suffix ? ` · ${suffix}` : null}
        </Badge>
        <span className="text-xs text-muted-foreground">
          작업 번호 <span className="font-mono">{job.id}</span> · 경과 <span className="font-mono">{seconds}</span>초
        </span>
        {queue ? (
          <span className="text-xs text-muted-foreground" data-testid="queue-position">
            {queue}
          </span>
        ) : null}
        {showCancel ? (
          <Button variant="outline" size="sm" className="ml-auto" onClick={onCancel}>
            취소
          </Button>
        ) : null}
      </div>

      {attempt ? (
        <p className="text-sm" role="status" data-testid="job-restart">
          {attempt}
        </p>
      ) : null}
      {silent ? (
        <p className="text-sm text-muted-foreground" role="status" data-testid="job-silent">
          {silent}
        </p>
      ) : null}

      {prog ? (
        <div className="flex flex-col gap-1">
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={prog.total}
            aria-valuenow={prog.processed}
          >
            <div className="h-full bg-primary transition-[width]" style={{ width: `${prog.percent}%` }} />
          </div>
          <p className="text-sm" data-testid="job-numbers">
            <span className="font-mono">{prog.processed}</span> / <span className="font-mono">{prog.total}</span> 줄
          </p>
          {left !== null ? (
            <p className="text-xs text-muted-foreground" data-testid="job-remaining">
              남은 시간 <span className="font-mono text-foreground">{remainingWord(left)}</span>
              <span data-testid="job-remaining-note"> · {REMAINING_NOTE}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      {state.donePredictions.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          앞 {state.donePredictions.length}줄은 이미 끝나 결과 번호 {state.doneResultId ?? "-"} 로 저장됐습니다. 아래 결과에 먼저 놓입니다.
        </p>
      ) : null}

      {state.doneError ? (
        <p className="text-sm text-destructive" role="alert" data-testid="done-error">
          {state.doneError}
        </p>
      ) : null}

      {state.cancelRequested && !["canceled", "succeeded", "failed"].includes(job.status) ? (
        <p className="text-sm" role="status" data-testid="cancel-requested">
          취소 요청을 보냈습니다
        </p>
      ) : null}
      {state.cancelError ? (
        <p className="text-sm text-destructive" role="alert" data-testid="cancel-error">
          {state.cancelError}
        </p>
      ) : null}

      {job.status === "failed" && job.error ? (
        <div className="flex items-start gap-2 text-sm" role="alert" data-testid="job-error">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">{job.error.message}</p>
            <p className="font-mono text-xs text-muted-foreground">{job.error.code}</p>
          </div>
        </div>
      ) : null}

      {state.readError ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="alert" data-testid="read-error">
          <span className="text-destructive">{state.readError}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            다시 읽기
          </Button>
        </div>
      ) : null}

      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">상태 기록</p>
        {state.steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">아직 받은 상태 변화가 없습니다.</p>
        ) : (
          <ul className="flex flex-col gap-0.5 text-xs" data-testid="job-steps">
            {state.steps.map((s, i) => (
              <li key={i}>
                <span className="font-mono text-muted-foreground">{clock(s.at)}</span>{" "}
                {s.from ? `${statusWord(s.from)} → ` : ""}
                {statusWord(s.to)}
                {s.reason ? <span className="text-muted-foreground"> ({s.reason})</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
