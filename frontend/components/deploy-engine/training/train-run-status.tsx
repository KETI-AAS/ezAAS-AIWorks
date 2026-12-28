"use client"

import Link from "next/link"
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TrainOutput } from "@/components/deploy-engine/training/train-output"
import { TrainRunAnalysis } from "@/components/deploy-engine/training/train-run-analysis"
import { TrainResultPanel } from "@/components/deploy-engine/training/train-result-panel"
import { useTrainRun } from "@/hooks/use-train-run"
import { cancelTrainRun } from "@/lib/deploy-engine/client"
import { attemptWord, silentWord } from "@/lib/deploy-engine/job-attempt"
import { failureView, provenanceView, statusText } from "@/lib/training/run-view"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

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
          <Button variant="outline" size="sm" data-testid="train-cancel" onClick={() => void cancel()}>
            취소
          </Button>
          {cancelMsg && <span className="text-sm text-destructive">{cancelMsg}</span>}
        </div>
      )}
      <TrainOutput key={jobId} jobId={jobId} finished={finished} />
      <TrainResultPanel jobId={jobId} status={job?.status ?? null} />
      {job?.status === "succeeded" ? <TrainRunAnalysis key={`analysis-${jobId}`} jobId={jobId} /> : null}
    </section>
  )
}
