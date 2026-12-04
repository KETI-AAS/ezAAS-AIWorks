"use client"

import { TrainArtifacts } from "@/components/training/train-artifacts"
import { Download } from "@/components/training/train-download"
import { TrainLog } from "@/components/training/train-log"
import { TrainRegister } from "@/components/training/train-register"
import { TrainResultRows } from "@/components/training/train-result-rows"
import { Verdict } from "@/components/training/train-verdict"
import { useTrainReport } from "@/hooks/use-train-report"
import { registerView } from "@/lib/training/register-view"
import { reportRows, verdictView } from "@/lib/training/report-view"

export function TrainResultPanel({ jobId, status }: { jobId: number; status: string | null }) {
  const { report, error, reload } = useTrainReport(jobId, status)
  const reg = report ? registerView(report, status) : null
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3" data-testid="train-result-slot">
      <h3 className="text-sm font-semibold">학습 결과</h3>
      <p className="text-xs text-muted-foreground">칸 옆 번호로 지울 칸을 알려 줍니다. AI 엔진이 적지 않은 칸은 「기록 없음」입니다.</p>
      {error && !report && <p className="text-sm text-destructive">{error.message}</p>}
      {!report && !error && <p className="text-sm text-muted-foreground">결과를 읽는 중…</p>}
      {report && reg && (
        <>
          <Verdict report={report} />
          <Download jobId={jobId} report={report} below={verdictView(report).kind === "below_threshold"} />
          <TrainArtifacts jobId={jobId} view={reg} />
          <TrainRegister jobId={jobId} view={reg} onRegistered={reload} />
          <TrainLog report={report} />
          <TrainResultRows groups={reportRows(report)} />
        </>
      )}
    </div>
  )
}
