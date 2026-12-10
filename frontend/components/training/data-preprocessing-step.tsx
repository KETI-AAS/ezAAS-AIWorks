"use client"

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Columns3,
  Database,
  Download,
  Filter,
  LoaderCircle,
  Rows3,
  Sparkles,
} from "lucide-react"
import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import type { CsvPreview } from "@/lib/training/csv-summary"
import {
  APPLIED_LATER_NOTE,
  DOWNLOAD_LATER_NOTE,
  PREVIEW_DESCRIPTION,
  previewFooter,
  rowCountCard,
} from "@/lib/training/preprocess-view"
import { type TrainingMappingRow } from "@/lib/training-data"

export function DataPreprocessingStep({
  mappingRows,
  sourceRowCount,
  preview,
  onBack,
  onReupload,
  onNext,
}: {
  mappingRows: TrainingMappingRow[]
  /** 올린 파일에서 읽지 못했으면 null(거짓 숫자 대신 「모름」을 보인다) */
  sourceRowCount: number | null
  /** 올린 파일의 머리줄 + 앞 행(읽은 그대로). 파일이 없으면 null */
  preview: CsvPreview | null
  onBack: () => void
  onReupload: () => void
  onNext: () => void
}) {
  const [progress, setProgress] = useState(0)
  const includedRows = mappingRows.filter((row) => row.status !== "excluded")
  const excludedRows = mappingRows.filter((row) => row.status === "excluded")
  const reviewRows = mappingRows.filter((row) => row.status === "review")
  // 행 수는 올린 파일에서 읽은 원본 값만 보인다(전처리 뒤 행 수는 지어내지 않는다 — 카드 0293)
  const rowCard = rowCountCard(sourceRowCount, preview)
  const isComplete = progress >= 100
  const processSteps = [
    "검증 결과 및 권장 조치 불러오기",
    "제외 컬럼 제거",
    "결측치 및 라벨 데이터 변환",
    "학습 데이터셋 생성",
  ]
  const activeStep = Math.min(Math.floor(progress / 25), processSteps.length - 1)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProgress((current) => {
        const next = Math.min(current + 5, 100)
        if (next === 100) window.clearInterval(timer)
        return next
      })
    }, 120)

    return () => window.clearInterval(timer)
  }, [])

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <div className="flex flex-col gap-4 border-b border-border px-6 py-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              5
            </span>
            <div>
              <h2 className="text-xl font-semibold">자동 전처리</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                이 화면은 올린 데이터를 바꾸지 않습니다. 전처리는 학습 데이터로 만들 때 적용됩니다.
                <br className="hidden sm:block" />
                올린 데이터를 확인한 후 AI Training을 진행하세요.
              </p>
            </div>
          </div>
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <Badge
              className={
                isComplete
                  ? "gap-1.5 rounded-full border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-700"
                  : "gap-1.5 rounded-full border-blue-200 bg-blue-50 px-3 py-1 text-blue-700"
              }
            >
              {isComplete ? <CircleCheck className="size-3.5" /> : <LoaderCircle className="size-3.5 animate-spin" />}
              {isComplete ? "전처리 완료" : "전처리 진행 중"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {isComplete ? "Mock preprocessing result" : `${progress}% 처리됨`}
            </span>
          </div>
        </div>

        {!isComplete ? (
          <div className="px-5 py-5">
            <section className="mx-auto flex max-w-3xl flex-col gap-6 rounded-xl border border-border bg-muted/10 px-6 py-8">
              <div className="flex items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Sparkles className="size-6 animate-pulse" />
                </span>
                <div>
                  <h3 className="text-lg font-semibold">학습 데이터를 전처리하고 있습니다</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    화면을 닫지 말고 잠시 기다려 주세요.
                  </p>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-medium">{processSteps[activeStep]}</span>
                  <span className="font-mono font-semibold tabular-nums">{progress}%</span>
                </div>
                <Progress value={progress} />
              </div>

              <ol className="grid gap-3 sm:grid-cols-2">
                {processSteps.map((step, index) => {
                  const done = index < activeStep
                  const active = index === activeStep
                  return (
                    <li key={step} className="flex items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-sm">
                      {done ? (
                        <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                          <Check className="size-3.5" />
                        </span>
                      ) : active ? (
                        <LoaderCircle className="size-5 animate-spin text-primary" />
                      ) : (
                        <span className="size-5 rounded-full border border-border bg-muted" />
                      )}
                      <span className={active ? "font-medium text-foreground" : "text-muted-foreground"}>{step}</span>
                    </li>
                  )
                })}
              </ol>

              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Badge variant="secondary">대상 컬럼 {includedRows.length}개</Badge>
                <Badge variant="secondary">제외 컬럼 {excludedRows.length}개</Badge>
                <Badge variant="secondary">권장 조치 {reviewRows.length}개</Badge>
              </div>
            </section>
          </div>
        ) : (
        <div className="flex flex-col gap-6 px-5 py-5">
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="전처리 결과 요약">
            <SummaryCard
              icon={<Database className="size-5" />}
              title="원본 컬럼"
              value={String(mappingRows.length)}
              suffix="개"
              description="Semantic Mapping 대상 컬럼"
              iconClassName="bg-blue-50 text-blue-600"
            />
            <SummaryCard
              icon={<Columns3 className="size-5" />}
              title="전처리 후 컬럼"
              value={String(includedRows.length)}
              suffix="개"
              description="학습 데이터에 포함된 컬럼"
              iconClassName="bg-emerald-50 text-emerald-600"
            />
            <SummaryCard
              icon={<Filter className="size-5" />}
              title="제외된 컬럼"
              value={String(excludedRows.length)}
              suffix="개"
              description={excludedRows.map((row) => row.column).join(", ") || "없음"}
              iconClassName="bg-orange-50 text-orange-600"
            />
            <SummaryCard
              icon={<Rows3 className="size-5" />}
              title={rowCard.title}
              value={rowCard.value}
              suffix={rowCard.suffix}
              description={rowCard.description}
              iconClassName="bg-violet-50 text-violet-600"
            />
          </section>


          <section className="overflow-hidden rounded-xl border border-border">
            <div className="flex flex-col gap-3 border-b border-border bg-muted/15 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">올린 데이터 미리보기(전처리 전)</h3>
                  <Badge variant="secondary" className="font-normal">최대 5행</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {PREVIEW_DESCRIPTION}
                </p>
              </div>
            </div>

            {preview?.ok && preview.columns.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-sm" data-testid="preprocess-preview-table">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="w-14 border-r border-border px-3 py-3 text-center text-xs font-medium text-muted-foreground">No.</th>
                      {preview.columns.map((column, columnIndex) => (
                        <th key={columnIndex} className="min-w-32 border-r border-border px-4 py-3 text-left font-mono text-xs font-semibold last:border-r-0">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="border-b border-border last:border-b-0 hover:bg-muted/15">
                        <td className="border-r border-border px-3 py-3 text-center font-mono text-xs text-muted-foreground">{rowIndex + 1}</td>
                        {preview.columns.map((_, columnIndex) => (
                          <td key={columnIndex} className="border-r border-border px-4 py-3 font-mono text-xs last:border-r-0">
                            {row[columnIndex] || "-"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border bg-muted/10 px-5 py-3 text-xs text-muted-foreground">
              <span data-testid="preprocess-preview-footer">{previewFooter(sourceRowCount, preview)}</span>
              <span className="flex items-center gap-1.5">
                <Check className="size-3.5 text-emerald-500" />
                {APPLIED_LATER_NOTE}
              </span>
            </div>
          </section>
        </div>
        )}

        <div className="flex flex-col gap-3 border-t border-border px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
          {isComplete ? (
            // 이 길은 실제로 전처리하지 않아 내려줄 학습 데이터가 없다(견본 줄을 내려주지 않는다 — 카드 0293)
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" disabled>
                <Download className="size-4" />
                데이터 다운로드
              </Button>
              <span className="text-xs text-muted-foreground">{DOWNLOAD_LATER_NOTE}</span>
            </div>
          ) : (
            <span aria-hidden />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={onBack}>
              <ArrowLeft className="size-4" />
              이전: 데이터 검증
            </Button>
            <Button type="button" onClick={onNext} disabled={!isComplete} className="sm:min-w-56">
              다음: AI Training 실행
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function SummaryCard({
  icon,
  title,
  value,
  suffix,
  description,
  iconClassName,
}: {
  icon: React.ReactNode
  title: string
  value: string
  suffix: string
  description: string
  iconClassName: string
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-5">
      <div className="flex items-start gap-4">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${iconClassName}`}>{icon}</span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
            <strong className="font-mono text-2xl font-bold tracking-tight tabular-nums">{value}</strong>
            <span className="text-sm font-medium text-muted-foreground">{suffix}</span>
          </div>
          <p className="mt-1.5 truncate text-xs leading-5 text-muted-foreground" title={description}>{description}</p>
        </div>
      </div>
    </div>
  )
}
