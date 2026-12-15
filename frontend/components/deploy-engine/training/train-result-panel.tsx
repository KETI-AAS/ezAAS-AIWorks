"use client"

import { useState, type MouseEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { TrainArtifacts } from "@/components/deploy-engine/training/train-artifacts"
import { TrainLog } from "@/components/deploy-engine/training/train-log"
import { TrainRegister } from "@/components/deploy-engine/training/train-register"
import { TrainResultRows } from "@/components/deploy-engine/training/train-result-rows"
import { useTrainReport } from "@/hooks/use-train-report"
import { getTrainRunReport, trainRunModelFileUrl, type TrainRunReport } from "@/lib/deploy-engine/client"
import { registerView } from "@/lib/training/register-view"
import { downloadView, reportRows, valueText, verdictView, type VerdictKind } from "@/lib/training/report-view"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

const KIND_CLASS: Record<VerdictKind, string> = {
  passed: "border-success bg-success/15 text-success",
  below_threshold: "border-destructive bg-destructive/15 text-destructive",
  not_set: "border-border bg-muted text-foreground",
  no_result: "border-dashed border-border bg-transparent text-muted-foreground",
  unknown: "border-warning bg-warning/15 text-warning-strong",
}

function Verdict({ report }: { report: TrainRunReport }) {
  const v = verdictView(report)
  return (
    <div>
      <Badge
        variant="outline"
        className={`h-auto whitespace-normal py-1 text-sm ${KIND_CLASS[v.kind]}`}
        data-testid="train-verdict"
        data-kind={v.kind}
      >
        {v.text}
      </Badge>
    </div>
  )
}

function Download({ jobId, report, below }: { jobId: number; report: TrainRunReport; below: boolean }) {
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
        {below && <span className="text-muted-foreground">합격 기준에 못 미쳐 모델을 만들지 않았습니다.</span>}
        {failure && (
          <span className="text-destructive" data-testid="train-download-error">
            {failure}
          </span>
        )}
      </div>
      <p className="text-muted-foreground">
        {valueText(f.file_name).text} · {valueText(f.size_bytes).text} 바이트 · 찾은 길 {valueText(f.found_by).text}
      </p>
      <p className="break-all text-muted-foreground">
        sha256 <code className="text-xs">{valueText(f.content_hash).text}</code>
      </p>
    </div>
  )
}

// 학습 결과 자리. 위에서부터 판정 · 모델 파일 · 묶음 받기 · 등록 · 칸 표(번호 · 이름 · 엔진 칸 · 값).
export function TrainResultPanel({ jobId, status }: { jobId: number; status: string | null }) {
  const { report, error, reload } = useTrainReport(jobId, status)
  const reg = report ? registerView(report, status) : null
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3" data-testid="train-result-slot">
      <h3 className="text-sm font-semibold">학습 결과</h3>
      <p className="text-xs text-muted-foreground">칸 옆 번호로 지울 칸을 알려 줍니다. AI 엔진이 적지 않은 칸은 「기록 없음」입니다.</p>
      {error && !report && <ErrorState title="학습 결과를 읽지 못했습니다" message={error.message} onRetry={reload} />}
      {!report && !error && <LoadingState label="결과를 읽는 중" rows={2} />}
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
