"use client"

import { JobLog } from "@/components/inference/job-log"
import { JobProgress } from "@/components/inference/job-progress"
import { PreparingNotice } from "@/components/inference/run-status"
import type { useInferenceRun } from "@/hooks/use-inference-run"

type Run = ReturnType<typeof useInferenceRun>

// 걸음 ② 추론 실행. 보내는 중 · 깨우는 중 알림과 큰 추론의 진행, 취소됨 글, 접힘 「엔진 기록 줄」.
// 걸음 ① 로 돌아온 취소 · 큰 추론 실패도 같은 자리에서 보인다(작은 추론의 실패 글은 입력 카드 쪽에서 보인다).
export function RunStep({ run }: { run: Run }) {
  const sending = run.phase === "uploading" || run.phase === "sending" || run.phase === "waiting"
  const known = run.job && run.job.status !== "unknown"
  return (
    <div className="flex flex-col gap-3" data-testid="run-step">
      {sending ? <PreparingNotice wait={run.wait} startedAt={run.startedAt} uploading={run.phase === "uploading"} /> : null}
      {run.job && (run.phase === "job" || known) ? <JobProgress state={run} onCancel={() => void run.cancel()} onRetry={run.retryRead} /> : null}
      {run.phase === "canceled" ? (
        <p className="text-sm text-muted-foreground" data-testid="canceled-note">
          작업이 취소되었습니다.
        </p>
      ) : null}
      <JobLog jobId={run.job?.id ?? null} />
    </div>
  )
}
