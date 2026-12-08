"use client"

import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  Check,
  CircleCheck,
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
import {
  TRAINING_VALIDATION_RESULTS,
  UPLOAD_PREVIEW_COLUMNS,
  UPLOAD_PREVIEW_ROWS,
  type TrainingMappingRow,
} from "@/lib/training-data"

export function DataPreprocessingStep({
  mappingRows,
  sourceRowCount,
  onBack,
  onReupload,
  onNext,
}: {
  mappingRows: TrainingMappingRow[]
  sourceRowCount: number
  onBack: () => void
  onReupload: () => void
  onNext: () => void
}) {
  const [progress, setProgress] = useState(0)
  const [selectedStep, setSelectedStep] = useState<number | null>(null)
  const includedRows = mappingRows.filter((row) => row.status !== "excluded")
  const excludedRows = mappingRows.filter((row) => row.status === "excluded")
  const reviewRows = mappingRows.filter((row) => row.status === "review")
  const includedColumns = includedRows.map((row) => row.column)
  const visibleColumns = UPLOAD_PREVIEW_COLUMNS.filter((column) =>
    includedColumns.includes(column),
  )
  const columnIndexes = visibleColumns.map((column) =>
    UPLOAD_PREVIEW_COLUMNS.indexOf(column),
  )
  const finalRowCount = Math.max(sourceRowCount - Math.round(sourceRowCount * 0.015), 0)
  const isComplete = progress >= 100
  const processSteps = [
    { title: "원본 확인", icon: Database, summary: "업로드 데이터와 컬럼 확인", details: mappingRows.map(({ column, meaning }) => `${column} · ${meaning}`) },
    { title: "기본 데이터 정리", icon: Sparkles, summary: "제외 컬럼과 결측치 확인", details: [
      `제외 컬럼: ${excludedRows.map(({ column }) => column).join(", ") || "없음"}`,
      `결측치 처리 권장 조치: ${TRAINING_VALIDATION_RESULTS[0].recommendation}`,
    ] },
    { title: "정리 결과 확인", icon: Filter, summary: "기본 정리 전후 비교", details: [] },
    { title: "AI 모델 입력에 맞추기", icon: Rows3, summary: "학습 입력 구성 확인", details: [
      `학습에 사용할 컬럼: ${includedColumns.join(", ") || "없음"}`,
      `라벨 변환 권장 조치: ${TRAINING_VALIDATION_RESULTS[1].recommendation}`,
      "모델별 입력 배열과 실제 라벨 변환 결과는 이 미리보기에서 제공되지 않습니다.",
    ] },
  ]
  const activeStep = Math.min(Math.floor(progress / 25), processSteps.length - 1)
  const showPreview = isComplete && selectedStep === processSteps.length - 1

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

  const downloadCsv = () => {
    const rows = [
      visibleColumns,
      ...UPLOAD_PREVIEW_ROWS.map((row) => columnIndexes.map((index) => row[index])),
    ]
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "preprocessed-training-data.csv"
    anchor.click()
    URL.revokeObjectURL(url)
  }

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
                {isComplete ? "자동 전처리 미리보기가 완료되었습니다." : "데이터 검증 결과를 바탕으로 자동 전처리를 미리 보는 중입니다."}
                <br className="hidden sm:block" />
                처리된 데이터를 확인한 후 AI Training을 진행하세요.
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

        {!isComplete && (
          <div className="px-5 py-5">
            <section className="mx-auto flex max-w-3xl flex-col gap-6 py-4">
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
                  <span className="font-medium">{processSteps[activeStep].title}</span>
                  <span className="font-mono font-semibold tabular-nums">{progress}%</span>
                </div>
                <Progress value={progress} />
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Badge variant="secondary">대상 컬럼 {includedRows.length}개</Badge>
                <Badge variant="secondary">제외 컬럼 {excludedRows.length}개</Badge>
                <Badge variant="secondary">권장 조치 {reviewRows.length}개</Badge>
              </div>
            </section>
          </div>
        )}

        {isComplete && (
        <section className="space-y-4 px-5 py-5" aria-labelledby="preprocessing-workflow-title">
          <h3 id="preprocessing-workflow-title" className="font-semibold">전처리 흐름</h3>
          <ol className="flex flex-col xl:flex-row xl:items-stretch">
            {processSteps.map(({ title, icon: Icon, summary }, index) => {
              return (
                <li key={title} className="flex min-w-0 flex-1 flex-col items-stretch xl:flex-row xl:items-center">
                  <button
                    type="button"
                    aria-expanded={selectedStep === index}
                    aria-controls={selectedStep === index ? "preprocessing-stage-detail" : undefined}
                    onClick={() => setSelectedStep(index)}
                    className={`flex h-full min-w-0 flex-1 flex-col gap-2 rounded-xl border bg-background p-4 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary ${selectedStep === index ? "border-primary ring-1 ring-primary" : "border-border"}`}
                  >
                    <span className="flex items-center gap-2 font-semibold"><Icon className="size-4 shrink-0 text-primary" aria-hidden />{title}</span>
                    <span className="text-xs text-muted-foreground">{summary}</span>
                    <span className="mt-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CircleCheck className="size-4 text-emerald-600" aria-hidden />
                      완료
                    </span>
                  </button>
                  {index < processSteps.length - 1 && <>
                    <ArrowDown className="my-1 size-4 self-center text-muted-foreground xl:hidden" aria-hidden />
                    <ArrowRight className="mx-1 hidden size-4 shrink-0 text-muted-foreground xl:block" aria-hidden />
                  </>}
                </li>
              )
            })}
          </ol>
          {selectedStep !== null && (
          <div id="preprocessing-stage-detail" className="rounded-xl border border-border bg-muted/20 p-4">
            <h4 className="font-semibold">{processSteps[selectedStep].title} 상세</h4>
            {selectedStep === 2 ? (
              <div className="mt-3 overflow-x-auto rounded-lg border border-border bg-background">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/40">
                    <tr>{["항목", "정리 전", "정리 후"].map((label) => <th key={label} scope="col" className="px-3 py-2 font-medium">{label}</th>)}</tr>
                  </thead>
                  <tbody>
                    {excludedRows.map(({ column }) => (
                      <tr key={column} className="border-t border-border">
                        <th scope="row" className="px-3 py-2 font-mono font-medium">{column}</th>
                        <td className="px-3 py-2">원본 데이터에 포함</td>
                        <td className="px-3 py-2">미리보기에서 제외</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border">
                      <th scope="row" className="px-3 py-2 font-medium">결측값</th>
                      <td className="px-3 py-2">원본 데이터 기준</td>
                      <td className="px-3 py-2">실제 대체값 비교 미제공</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {processSteps[selectedStep].details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>}
          </div>
          )}
        </section>
        )}

        {showPreview && (
        <div className="flex flex-col gap-6 px-5 py-5">
          <section className="overflow-hidden rounded-xl border border-border">
            <div className="flex flex-col gap-3 border-b border-border bg-muted/15 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">전처리된 데이터 미리보기</h3>
                  <Badge variant="secondary" className="font-normal">최대 5행</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  제외 컬럼을 제거한 기존 업로드 미리보기 데이터입니다.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="w-14 border-r border-border px-3 py-3 text-center text-xs font-medium text-muted-foreground">No.</th>
                    {visibleColumns.map((column) => (
                      <th key={column} className="min-w-32 border-r border-border px-4 py-3 text-left font-mono text-xs font-semibold last:border-r-0">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {UPLOAD_PREVIEW_ROWS.map((row, rowIndex) => (
                    <tr key={rowIndex} className="border-b border-border last:border-b-0 hover:bg-muted/15">
                      <td className="border-r border-border px-3 py-3 text-center font-mono text-xs text-muted-foreground">{rowIndex + 1}</td>
                      {columnIndexes.map((columnIndex) => (
                        <td key={columnIndex} className="border-r border-border px-4 py-3 font-mono text-xs last:border-r-0">
                          {row[columnIndex] || "-"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-border bg-muted/10 px-5 py-3 text-xs text-muted-foreground">
              <span>전체 {finalRowCount.toLocaleString("ko-KR")}행 중 {UPLOAD_PREVIEW_ROWS.length}행 표시</span>
              <span className="flex items-center gap-1.5">
                <Check className="size-3.5 text-emerald-500" />
                자동 전처리 적용 완료
              </span>
            </div>
          </section>
        </div>
        )}

        <div className="flex flex-col gap-3 border-t border-border px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
          {isComplete ? (
            <Button
              type="button"
              variant="outline"
              onClick={downloadCsv}
              className="border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            >
              <Download className="size-4" />
              데이터 다운로드
            </Button>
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
