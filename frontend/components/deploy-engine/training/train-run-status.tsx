"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TrainOutput } from "@/components/deploy-engine/training/train-output"
import { TrainRunAnalysis } from "@/components/deploy-engine/training/train-run-analysis"
import { TrainResultPanel } from "@/components/deploy-engine/training/train-result-panel"
import { useTrainRun } from "@/hooks/use-train-run"
import { cancelTrainRun } from "@/lib/deploy-engine/client"
import { attemptWord, silentWord } from "@/lib/deploy-engine/job-attempt"
import { inputErrorLine } from "@/lib/training/failure-reason"
import { failureView, provenanceView, statusText } from "@/lib/training/run-view"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

// 실패한 학습의 출력에 사람이 읽을 까닭이 있으면 실패 글 바로 아래에 보인다. 없으면 아무것도 더하지 않는다.
function FailureReason({ jobId }: { jobId: number }) {
  const [line, setLine] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void inputErrorLine(jobId, () => alive).then((found) => {
      if (alive) setLine(found)
    })
    return () => {
      alive = false
    }
  }, [jobId])
  return line ? (
    <p className="text-destructive" data-testid="train-failure-reason">
      {line}
    </p>
  ) : null
}

// 시작한 학습 하나의 상태 · 실패 까닭. 결과 숫자는 다른 조각이 아래 자리에 붙인다.
export function TrainRunStatus({ jobId }: { jobId: number }) {
  const { job, error, finished, reload } = useTrainRun(jobId)
  const [cancelMsg, setCancelMsg] = useState<string | null>(null)
  const failure = job ? failureView(job) : null
  const prov = job ? provenanceView(job) : null

  async function cancel() {
    const r = await cancelTrainRun(jobId)
    setCancelMsg(r.kind === "ok" ? null : r.message)
    void reload()
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4" data-testid="train-status">
      <h2 className="text-base font-semibold">학습 작업</h2>
      <p className="text-sm">
        작업 번호 <span data-testid="train-job-id">{jobId}</span>{" "}
        <Link href={`/training/runs/${jobId}`} className="text-primary underline" data-testid="train-run-link">
          다시 볼 주소
        </Link>
      </p>
      <p className="text-sm" data-testid="train-state">
        {job ? statusText(job) : "상태를 불러오는 중…"}
      </p>
      {job && attemptWord(job.attempt, job.restarted) && (
        <p className="text-sm" role="status" data-testid="train-attempt">
          {attemptWord(job.attempt, job.restarted)}
        </p>
      )}
      {job && silentWord(job.status, job.silent_seconds) && (
        <p className="text-sm text-muted-foreground" role="status" data-testid="train-silent">
          {silentWord(job.status, job.silent_seconds)}
        </p>
      )}
      {error && <ErrorState title="학습 상태를 읽지 못했습니다" message={error} />}
      {failure && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-destructive" data-testid="train-failure-message">
            {failure.message}
          </p>
          <FailureReason key={jobId} jobId={jobId} />
          {failure.code && (
            <details>
              <summary className="cursor-pointer text-muted-foreground">자세히</summary>
              <p>
                오류 코드 <code data-testid="train-failure-code">{failure.code}</code>
              </p>
            </details>
          )}
        </div>
      )}
      {prov && (
        <div>
          <Badge variant="outline" data-testid="train-provenance">
            {prov.text}
          </Badge>
        </div>
      )}
      {job && !finished && (
        <div className="flex items-center gap-2">
          <ConfirmDialog
            trigger={
              <Button variant="outline" size="sm" data-testid="train-cancel">
                취소
              </Button>
            }
            title="이 학습을 취소할까요?"
            description="진행 중인 학습이 멈추고 되돌릴 수 없습니다. 같은 학습을 하려면 처음부터 다시 시작해야 합니다."
            confirmLabel="학습 취소"
            cancelLabel="계속 진행"
            onConfirm={cancel}
          />
          {cancelMsg && <span className="text-sm text-destructive">{cancelMsg}</span>}
        </div>
      )}
      <TrainOutput key={jobId} jobId={jobId} finished={finished} />
      <TrainResultPanel jobId={jobId} status={job?.status ?? null} />
      {job?.status === "succeeded" ? <TrainRunAnalysis key={`analysis-${jobId}`} jobId={jobId} /> : null}
    </section>
  )
}
