"use client"

import { TrainResultRows } from "@/components/deploy-engine/training/train-result-rows"
import { ErrorState, LoadingState } from "@/components/states"
import { useTrainReport } from "@/hooks/use-train-report"
import { useTrainRun } from "@/hooks/use-train-run"
import { reportRows } from "@/lib/training/report-view"
import { statusText } from "@/lib/training/run-view"

// 학습 하나에 엔진이 적어 둔 정보 전부. 사용자 화면에는 요약 몇 줄만 두고 나머지는 여기서 본다(사람 12-29).
export function TrainJobDetail({ jobId }: { jobId: number }) {
  const { job, error: jobError } = useTrainRun(jobId)
  const { report, error, reload } = useTrainReport(jobId, job?.status ?? null)
  return (
    <div className="flex flex-col gap-4" data-testid="admin-train-detail">
      {jobError && !job && <ErrorState title="학습 상태를 읽지 못했습니다" message={jobError} />}
      {job && (
        <p className="text-sm">
          상태 <span className="font-semibold">{statusText(job)}</span>
        </p>
      )}
      {error && !report && <ErrorState title="학습 정보를 읽지 못했습니다" message={error.message} onRetry={reload} />}
      {!report && !error && !jobError && <LoadingState label="학습 정보를 읽는 중" rows={4} />}
      {report && (
        <>
          <p className="text-xs text-muted-foreground">AI 엔진이 적지 않은 칸은 「기록 없음」입니다.</p>
          <TrainResultRows groups={reportRows(report)} />
        </>
      )}
    </div>
  )
}
