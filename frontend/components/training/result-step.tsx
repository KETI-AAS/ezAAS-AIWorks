"use client"

import { ArrowLeft, CircleAlert, CircleCheck, RotateCcw } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { ResultCompare } from "@/components/training/result-compare"
import { TrainArtifacts } from "@/components/training/train-artifacts"
import { Download } from "@/components/training/train-download"
import { TrainLog } from "@/components/training/train-log"
import { TrainOutput } from "@/components/training/train-output"
import { TrainRegister } from "@/components/training/train-register"
import { TrainResultRows } from "@/components/training/train-result-rows"
import { Verdict } from "@/components/training/train-verdict"
import { usePreviousRun } from "@/hooks/use-previous-run"
import { useTrainReport } from "@/hooks/use-train-report"
import { useTrainRun } from "@/hooks/use-train-run"
import type { TrainRunReport } from "@/lib/de/client"
import { nextGeneration } from "@/lib/registry/ancestry-text"
import type { CatalogAncestry } from "@/lib/registry/catalog-types"
import { modelHref } from "@/lib/registry/model-links"
import { registerView, type RegisterView } from "@/lib/training/register-view"
import { trainedName } from "@/lib/training/trained-name"
import { NO_RECORD, reportRows, valueText, verdictView } from "@/lib/training/report-view"
import { bandView, finishedText, primaryMetricText, type BandTone } from "@/lib/training/result-text"
import { failureView } from "@/lib/training/run-view"

const BAND_CLASS: Record<BandTone, { box: string; icon: string; title: string; text: string }> = {
  ok: {
    box: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30",
    icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    title: "text-emerald-700 dark:text-emerald-400",
    text: "text-emerald-700/80 dark:text-emerald-400/80",
  },
  neutral: {
    box: "border-border bg-muted/40",
    icon: "bg-muted text-muted-foreground",
    title: "text-foreground",
    text: "text-muted-foreground",
  },
  bad: {
    box: "border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30",
    icon: "bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400",
    title: "text-red-700 dark:text-red-400",
    text: "text-red-700/80 dark:text-red-400/80",
  },
}

function InfoRow({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={mono ? "break-all font-mono text-sm text-foreground" : "text-sm font-medium text-foreground"}>{value}</span>
    </div>
  )
}

function Header() {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">7</span>
      <div>
        <h2 className="text-lg font-semibold">결과 확인</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">학습 결과를 확인하고 새 모델을 등록합니다.</p>
      </div>
    </div>
  )
}

type InfoProps = {
  report: TrainRunReport | null
  reg: RegisterView | null
  jobId: number
  modelName: string | null
  datasetName: string | null
  startAncestry: CatalogAncestry | null
}

// 오른쪽 「모델 정보」. 모델 버전은 등록된 뒤에만 정해진다.
function ModelInfo({ report, reg, jobId, modelName, datasetName, startAncestry }: InfoProps) {
  const datasetId = report ? valueText(report.run.ai_ready_dataset_id) : null
  const dataset = datasetName ?? (datasetId && !datasetId.empty ? `데이터셋 ${datasetId.text}` : NO_RECORD)
  const version = reg?.versionId != null ? `버전 ${reg.versionId}` : "등록하면 정해집니다"
  // 새 모델의 바탕 모델 · 세대(0259): 출발 모델 버전의 계보에서 — 바탕 모델은 이어 받고 세대 + 1. 출발 버전의 계보를 모르면 두 줄을 두지 않는다
  const next = startAncestry ? nextGeneration(startAncestry) : null
  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-border p-5" data-testid="train-model-info">
      <h3 className="text-sm font-semibold">모델 정보</h3>
      {/* 출발 모델과 학습 결과로 생길 새 모델을 따로 — 새 모델 칸에 출발 모델 이름이 보이던 것(전수표 어긋남 · 12-08) */}
      <InfoRow label="새 모델 이름" value={modelName ? `${trainedName(modelName, jobId)}${reg?.versionId != null ? "" : " (등록하면)"}` : NO_RECORD} />
      <Separator />
      <InfoRow label="출발 모델" value={modelName ?? NO_RECORD} />
      <Separator />
      {next && (
        <>
          <InfoRow label="바탕 모델 (Base model)" value={next.baseModel} />
          <Separator />
          <InfoRow label="세대 (Generation)" value={`새 모델 ${next.generation}`} />
          <Separator />
        </>
      )}
      <InfoRow label="모델 버전 (Version)" value={version} />
      <Separator />
      <InfoRow label="학습 데이터" value={dataset} mono />
      <Separator />
      <InfoRow label="학습 끝난 때" value={finishedText(report?.run.finished_at) ?? NO_RECORD} mono />
      <Separator />
      <InfoRow label="판정" value={report ? <Verdict report={report} /> : NO_RECORD} />
      <Separator />
      <section className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">받기</h4>
        {report && <Download jobId={jobId} report={report} below={verdictView(report).kind === "below_threshold"} />}
        {reg && <TrainArtifacts jobId={jobId} view={reg} />}
      </section>
    </aside>
  )
}

// 7단계 「결과 확인」. 단계 틀에는 다음 조각이 잇는다.
export function ResultStep({
  jobId,
  versionId,
  modelName,
  startAncestry = null,
  datasetName,
  onBack,
  onRestart,
}: {
  jobId: number
  versionId: number | null
  modelName: string | null
  /** 출발 모델 버전(versionId)의 바탕 모델 계보(0259). 모르면 null. */
  startAncestry?: CatalogAncestry | null
  datasetName: string | null
  onBack: () => void
  onRestart: () => void
}) {
  const { job } = useTrainRun(jobId)
  const status = job?.status ?? null
  const { report, error, reload } = useTrainReport(jobId, status)
  const done = status === "succeeded"
  const { view, loading } = usePreviousRun(jobId, versionId, done ? report : null)
  const reg = report ? registerView(report, status) : null
  const band = bandView(status, report ? verdictView(report) : null, job ? (failureView(job)?.message ?? null) : null)
  const style = BAND_CLASS[band.tone]
  const bad = band.tone === "bad"
  const detailHref = reg?.versionId ?? versionId
  const primary = report ? primaryMetricText(report) : null

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2" data-testid="train-result-step">
        <Header />
        {error && !report && <p className="text-sm text-destructive">{error.message}</p>}
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="flex flex-col gap-4 rounded-xl border border-border p-5">
            <h3 className="text-sm font-semibold">성능 비교</h3>
            {primary && (
              <p className="text-sm font-medium" data-testid="train-primary-metric">
                {primary}
              </p>
            )}
            {done && <ResultCompare view={view} loading={loading} />}
          </div>
          <ModelInfo report={report} reg={reg} jobId={jobId} modelName={modelName} datasetName={datasetName} startAncestry={startAncestry} />
        </div>

        <div className={`flex items-start gap-3 rounded-xl border p-4 ${style.box}`} data-testid="train-band" data-tone={band.tone}>
          <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${style.icon}`}>
            {bad ? <CircleAlert className="size-5" /> : <CircleCheck className="size-5" />}
          </span>
          <div>
            <p className={`text-sm font-semibold ${style.title}`}>{band.title}</p>
            <p className={`mt-0.5 text-sm ${style.text}`}>{band.text}</p>
          </div>
        </div>

        {report && (
          <details className="rounded-xl border border-border p-4" data-testid="train-detail">
            <summary className="cursor-pointer text-sm font-semibold">자세한 학습 기록</summary>
            <div className="mt-3 flex flex-col gap-4">
              <TrainLog report={report} />
              <TrainOutput key={jobId} jobId={jobId} />
              <TrainResultRows groups={reportRows(report)} />
            </div>
          </details>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:items-start sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <Button variant="outline" onClick={onRestart}>
              <RotateCcw />
              새 학습 시작
            </Button>
            {detailHref === null ? (
              <Button variant="outline" disabled>
                모델 상세 보기
              </Button>
            ) : (
              <Link href={modelHref(detailHref)} className={buttonVariants({ variant: "outline" })} data-testid="train-model-detail">
                모델 상세 보기
              </Link>
            )}
            {reg && <TrainRegister jobId={jobId} view={reg} onRegistered={reload} />}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
