"use client"

import { useState, type MouseEvent } from "react"

import { TrainArtifacts } from "@/components/deploy-engine/training/train-artifacts"
import { TrainLog } from "@/components/deploy-engine/training/train-log"
import { TrainRegister } from "@/components/deploy-engine/training/train-register"
import { TrainResultSummary } from "@/components/deploy-engine/training/train-result-summary"
import { useTrainReport } from "@/hooks/use-train-report"
import { formatBytes } from "@/lib/inference/checks"
import { getTrainRunReport, trainRunModelFileUrl, type TrainRunReport } from "@/lib/deploy-engine/client"
import { registerView } from "@/lib/training/register-view"
import { downloadView, valueText } from "@/lib/training/report-view"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

function Download({ jobId, report }: { jobId: number; report: TrainRunReport }) {
  // 누를 때 다시 읽어 바뀐 판정은 그 보고(report)에만 묶는다 — 보고가 새로 오면 새 보고를 따른다.
  const [override, setOverride] = useState<{ base: TrainRunReport; view: ReturnType<typeof downloadView> } | null>(null)
  const view = override?.base === report ? override.view : downloadView(report)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const f = report.model_file

  // 누를 때 엔진 상태를 다시 읽는다 — 화면을 연 뒤 파일이 정리돼도 오류 몸통이 파일로 받아지지 않게.
  const onClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      const res = await getTrainRunReport(jobId)
      if (res.kind !== "ok") {
        setFailure(res.message)
        return
      }
      const fresh = downloadView(res.data)
      if (fresh.kind !== "ready") {
        setOverride({ base: report, view: fresh })
        return
      }
      const a = document.createElement("a")
      a.href = trainRunModelFileUrl(jobId)
      a.download = ""
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (view.kind !== "ready" || typeof f !== "object" || f === null) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid={view.kind === "none" ? "train-download-none" : "train-download-state"}
        data-kind={view.kind}
      >
        {view.text}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={trainRunModelFileUrl(jobId)}
          download
          onClick={onClick}
          aria-disabled={busy}
          className={`rounded-md border border-border px-3 py-1 font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-50" : ""}`}
          data-testid="train-download"
        >
          모델 파일 내려받기
        </a>
        {failure && (
          <span className="text-destructive" data-testid="train-download-error">
            {failure}
          </span>
        )}
      </div>
      <p className="text-muted-foreground">
        {valueText(f.file_name).text} · {typeof f.size_bytes === "number" ? formatBytes(f.size_bytes) : valueText(f.size_bytes).text}
      </p>
    </div>
  )
}

// 학습 결과 자리. 위에서부터 요약 몇 줄 · 모델 파일 · 묶음 받기 · 등록 · 진행 기록.
// 합격 판정은 보이지 않는다(사람 12-29 「판정 줄을 빼고 지표만」). 등록이 막힌 까닭은 등록 자리가 말한다.
// 엔진이 적은 칸 전부는 관리 화면(/admin/jobs/train/번호)에 있다.
export function TrainResultPanel({ jobId, status }: { jobId: number; status: string | null }) {
  const { report, error, reload } = useTrainReport(jobId, status)
  const reg = report ? registerView(report, status) : null
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3" data-testid="train-result-slot">
      <h3 className="text-sm font-semibold">학습 결과</h3>
      {error && !report && <ErrorState title="학습 결과를 읽지 못했습니다" message={error.message} onRetry={reload} />}
      {!report && !error && <LoadingState label="결과를 읽는 중" rows={2} />}
      {report && reg && (
        <>
          <TrainResultSummary report={report} />
          <Download jobId={jobId} report={report} />
          <TrainArtifacts jobId={jobId} view={reg} />
          <TrainRegister jobId={jobId} view={reg} onRegistered={reload} />
          <TrainLog report={report} />
        </>
      )}
    </div>
  )
}
