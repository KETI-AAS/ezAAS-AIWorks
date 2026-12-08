"use client"

import { ArrowDown, ArrowLeft, ArrowRight, Database, Filter, LoaderCircle, Rows3, Sparkles } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

const steps = [
  { title: "원본 확인", icon: Database },
  { title: "기본 데이터 정리", icon: Sparkles },
  { title: "정리 결과 확인", icon: Filter },
  { title: "AI 모델 입력에 맞추기", icon: Rows3 },
]
const operationLabels: Record<string, string> = {
  trim_whitespace: "앞뒤 공백 제거",
  standardize_missing_values: "N/A 등 결측 표기를 빈 값으로 통일",
  normalize_numeric_representation: "숫자 표기를 숫자 값으로 변환",
}
const failedStageLabels: Record<string, string> = {
  initial_profile: "원본 확인",
  quality_assessment: "원본 품질 평가",
  common_cleaning_plan: "기본 데이터 정리",
  cleaning_log: "기본 데이터 정리",
  updated_profile: "정리 결과 확인",
  execute_generated_preprocessing: "AI 모델 입력에 맞추기",
  validation_report: "모델 입력 검증",
}
type Cell = string | number | boolean | null
interface PreprocessingResult {
  columns: { name: string; values: Cell[] }[] | null
  cleaning: {
    column: string
    operations: Record<string, number>
    examples: { row: number; before: Cell; after: Cell }[]
  }[] | null
  plan: string[] | null
  passed: boolean
  failedStage?: string
}

function displayCell(value: Cell, showRepresentation: boolean) {
  if (value === null) return "결측값"
  return typeof value === "string" && showRepresentation ? JSON.stringify(value) : String(value)
}

function DetailTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/40">
          <tr>{headers.map((label, index) => <th key={index} scope="col" className="whitespace-nowrap px-4 py-2 font-medium">{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-border">
              {row.map((value, column) => <td key={column} className="whitespace-pre px-4 py-2 font-mono text-xs">{value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StageDetails({ result, step }: { result: PreprocessingResult; step: number }) {
  const { columns } = result
  if (step === 0 && columns) {
    const headers = ["No.", ...columns.map(({ name }) => name)]
    const rows = Array.from({ length: columns[0]?.values.length ?? 0 }, (_, index) => [
      String(index + 1), ...columns.map(({ values }) => displayCell(values[index] ?? null, false)),
    ])
    return rows.length ? <DetailTable headers={headers} rows={rows} /> : <p className="text-sm text-muted-foreground">CSV에 데이터 행이 없습니다.</p>
  }
  if (step === 1 && result.cleaning) {
    const rows = result.cleaning.flatMap(({ column, operations }) =>
      Object.keys(operations).map((operation) => [column, operationLabels[operation] ?? operation]),
    )
    return rows.length
      ? <DetailTable headers={["컬럼", "정리 작업"]} rows={rows} />
      : <p className="text-sm text-muted-foreground">적용한 기본 정리 작업이 없습니다.</p>
  }
  if (step === 2 && result.cleaning) {
    const rows = result.cleaning.flatMap(({ column, examples }) => examples.map(({ row, before, after }) => [
      String(row), column, displayCell(before, true), displayCell(after, true),
    ]))
    return rows.length
      ? <DetailTable headers={["행", "컬럼", "정리 전", "정리 후"]} rows={rows} />
      : <p className="text-sm text-muted-foreground">정리 과정에서 바뀐 값이 없습니다.</p>
  }
  if (step === 3 && result.plan?.length) {
    return <ul className="list-disc space-y-2 pl-5 text-sm">{result.plan.map((line, index) => <li key={index}>{line}</li>)}</ul>
  }
  return <p className="text-sm text-muted-foreground">이 단계의 결과가 아직 없습니다.</p>
}

export function DataPreprocessingStep({
  file, modelId, onBack, onReupload, onNext, onValidated,
}: {
  file: File
  modelId: string
  onBack: () => void
  onReupload: () => void
  onNext: () => void
  onValidated: (passed: boolean) => void
}) {
  const [selectedStep, setSelectedStep] = useState<number | null>(null)
  const isCsv = file.name.toLowerCase().endsWith(".csv")
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(isCsv)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PreprocessingResult | null>(null)
  const request = useRef<{ attempt: number; promise: Promise<PreprocessingResult> } | null>(null)

  useEffect(() => {
    if (!isCsv) return
    let active = true
    if (request.current?.attempt !== attempt) {
      const body = new FormData()
      body.set("file", file)
      body.set("modelId", modelId)
      request.current = {
        attempt,
        promise: fetch("/api/training/preprocessing", { method: "POST", body }).then(async (response) => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error ?? "전처리 요청에 실패했습니다.")
          return data
        }),
      }
    }
    onValidated(false)
    void request.current.promise.then(
      (data) => {
        if (!active) return
        setResult(data)
        onValidated(data.passed)
        setPending(false)
      },
      (reason: unknown) => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : "전처리 요청에 실패했습니다.")
        setPending(false)
      },
    )
    return () => { active = false }
  }, [attempt, file, isCsv, modelId, onValidated])

  function retry() {
    setSelectedStep(null)
    setError(null)
    setResult(null)
    setPending(true)
    setAttempt((current) => current + 1)
  }

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-6">
          <div className="flex items-start gap-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">5</span>
            <div>
              <h2 className="text-xl font-semibold">자동 전처리</h2>
              <p className="mt-1 text-sm text-muted-foreground">CSV를 정리하고 AI 모델 입력에 맞춥니다.</p>
            </div>
          </div>
          {result && <Badge variant={result.passed ? "secondary" : "destructive"}>{result.passed ? "검증 통과" : "검증 실패"}</Badge>}
        </header>

        {pending ? (
          <div role="status" className="flex items-center gap-3 px-6 py-8">
            <LoaderCircle className="size-5 text-primary motion-safe:animate-spin" aria-hidden />
            <p className="font-medium">학습 데이터를 전처리하고 있습니다.</p>
          </div>
        ) : (
          <>
            {!result?.passed && (
              <div className="space-y-3 px-6 py-5">
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                {isCsv
                  ? <Button type="button" variant="outline" onClick={retry}>다시 실행</Button>
                  : <p className="text-sm text-muted-foreground">이 전처리 흐름은 CSV 파일을 사용합니다. <button type="button" className="text-primary underline" onClick={onReupload}>CSV 다시 선택</button></p>}
              </div>
            )}

            {result && (
              <section className="space-y-4 px-6 py-5" aria-label="전처리 흐름">
                {!result.passed && (
                  <p role="alert" className="text-sm text-destructive">
                    {result.failedStage ? `${failedStageLabels[result.failedStage] ?? "전처리"} 단계에서 작업을 완료하지 못했습니다.` : "모델 입력 검증을 통과하지 못했습니다."}
                  </p>
                )}
                <ol className="flex flex-col xl:flex-row">
                  {steps.map(({ title, icon: Icon }, index) => (
                    <li key={title} className="flex min-w-0 flex-1 flex-col xl:flex-row xl:items-center">
                      <button
                        type="button"
                        aria-expanded={selectedStep === index}
                        aria-controls={selectedStep === index ? "preprocessing-stage-detail" : undefined}
                        onClick={() => setSelectedStep(index)}
                        className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-xl border p-3 text-left text-sm font-semibold hover:bg-muted/40",
                          selectedStep === index ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border")}
                      >
                        <Icon className="size-4 shrink-0 text-primary" aria-hidden />{title}
                      </button>
                      {index < steps.length - 1 && <>
                        <ArrowDown className="my-1 size-4 self-center text-muted-foreground xl:hidden" aria-hidden />
                        <ArrowRight className="mx-1 hidden size-4 shrink-0 text-muted-foreground xl:block" aria-hidden />
                      </>}
                    </li>
                  ))}
                </ol>
                {selectedStep !== null && (
                  <div id="preprocessing-stage-detail" className="space-y-3 rounded-xl border border-border p-4">
                    <h3 className="font-semibold">{["원본 CSV · 처음 5행", "기본 정리 작업", "정리 전후 비교", "모델 입력 변환 계획"][selectedStep]}</h3>
                    <StageDetails result={result} step={selectedStep} />
                  </div>
                )}
              </section>
            )}
          </>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-5">
          <Button type="button" variant="outline" onClick={onBack} disabled={pending}><ArrowLeft className="size-4" />이전: 데이터 검증</Button>
          <Button type="button" onClick={onNext} disabled={!result?.passed}><span>다음: AI Training 실행</span><ArrowRight className="size-4" /></Button>
        </footer>
      </CardContent>
    </Card>
  )
}
