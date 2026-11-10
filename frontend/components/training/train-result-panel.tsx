"use client"

import { Badge } from "@/components/ui/badge"
import { TrainResultRows } from "@/components/training/train-result-rows"
import { useTrainReport } from "@/hooks/use-train-report"
import { trainRunModelFileUrl, type TrainRunReport } from "@/lib/de/client"
import { reportRows, valueText, verdictView, type VerdictKind } from "@/lib/training/report-view"

const KIND_CLASS: Record<VerdictKind, string> = {
  passed: "border-emerald-600 bg-emerald-100 text-emerald-900",
  below_threshold: "border-red-600 bg-red-100 text-red-900",
  not_set: "border-slate-400 bg-slate-100 text-slate-800",
  no_result: "border-dashed border-border bg-transparent text-muted-foreground",
  unknown: "border-amber-600 bg-amber-100 text-amber-900",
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
  const f = report.model_file
  if (!f) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="train-download-none">
        모델 파일 — 엔진 기록 없음
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={trainRunModelFileUrl(jobId)}
          download
          className="rounded-md border border-border px-3 py-1 font-medium hover:bg-muted"
          data-testid="train-download"
        >
          모델 파일 내려받기
        </a>
        {below && <span className="text-muted-foreground">판정 미달 — 만든 모델 판이 없다.</span>}
        {f.found_by === "conflict" && (
          <span className="font-medium text-amber-700" data-testid="train-download-conflict">
            엔진의 두 기록이 서로 다른 파일을 가리킨다.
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

// 학습 결과 자리. 위에서부터 판정 · 내려받기 · 칸 표(번호 · 이름 · 엔진 칸 · 값).
export function TrainResultPanel({ jobId, status }: { jobId: number; status: string | null }) {
  const { report, error } = useTrainReport(jobId, status)
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3" data-testid="train-result-slot">
      <h3 className="text-sm font-semibold">학습 결과</h3>
      <p className="text-xs text-muted-foreground">칸 옆 번호로 지울 칸을 알려 준다. 엔진이 적지 않은 칸은 「엔진 기록 없음」이다.</p>
      {error && !report && <p className="text-sm text-destructive">{error.message}</p>}
      {!report && !error && <p className="text-sm text-muted-foreground">결과를 읽는 중…</p>}
      {report && (
        <>
          <Verdict report={report} />
          <Download jobId={jobId} report={report} below={verdictView(report).kind === "below_threshold"} />
          <TrainResultRows groups={reportRows(report)} />
        </>
      )}
    </div>
  )
}
