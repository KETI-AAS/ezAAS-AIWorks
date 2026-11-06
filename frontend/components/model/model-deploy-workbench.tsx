"use client"

import {
  ArrowLeft,
  Check,
  Database,
  FileImage,
  Info,
  LoaderCircle,
  Minus,
  Play,
  Plus,
  Power,
  RotateCcw,
  Target,
  UploadCloud,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useMemo, useState } from "react"
import { toast } from "sonner"

import { DePredictionResult } from "@/components/model/de-prediction-result"
import { DeServingStatus } from "@/components/model/de-serving-status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { useModelServing } from "@/hooks/use-model-serving"
import { useOnlinePredict } from "@/hooks/use-online-predict"
import type { Binding } from "@/lib/de/bindings"
import { buildRows, describeInputError, ONLINE_MAX_ROWS, type InputError } from "@/lib/de/predict-flow"
import {
  getTaskThumbnail,
  type Dataset,
  type DatasetColumn,
  type Model,
} from "@/lib/registry-data"
import { cn } from "@/lib/utils"

const STEPS = ["입력값 작성", "추론 실행", "결과 확인"] as const

function inputType(column: DatasetColumn): React.HTMLInputTypeAttribute {
  if (column.type === "number") return "number"
  if (column.type === "datetime") return "datetime-local"
  return "text"
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <ol className="grid grid-cols-3 items-center gap-2 sm:gap-4">
      {STEPS.map((label, index) => {
        const stepNumber = index + 1
        const isComplete = stepNumber < currentStep
        const isCurrent = stepNumber === currentStep

        return (
          <li key={label} className="relative flex min-w-0 items-center">
            <div className="relative z-10 flex min-w-0 items-center gap-2 bg-background pr-2 sm:gap-2.5 sm:pr-4">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors",
                  isCurrent && "border-primary bg-primary text-primary-foreground",
                  isComplete && "border-primary/20 bg-primary/10 text-primary",
                  !isComplete && !isCurrent &&
                    "border-border bg-muted/60 text-muted-foreground"
                )}
              >
                {isComplete ? <Check className="size-3.5" /> : stepNumber}
              </span>
              <span
                className={cn(
                  "truncate text-xs sm:text-sm",
                  isCurrent
                    ? "font-semibold text-foreground"
                    : isComplete
                      ? "font-medium text-foreground/80"
                      : "font-medium text-muted-foreground"
                )}
              >
                {label}
              </span>
            </div>

            {index < STEPS.length - 1 && (
              <span className="absolute left-6 right-0 top-1/2 h-px -translate-y-1/2 bg-border" />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function ModelDeployWorkbench({
  model,
  dataset,
  binding,
}: {
  model: Model
  dataset: Dataset
  binding: Binding | null
}) {
  const emptyValues = useMemo(
    () => Object.fromEntries(dataset.columns.map((column) => [column.name, ""])),
    [dataset.columns]
  )

  const [values, setValues] = useState<Record<string, string>>(emptyValues)
  const [inputRows, setInputRows] = useState<Record<string, string>[]>(() => [{ ...emptyValues }])
  const [selectedRows, setSelectedRows] = useState<number[]>([])
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File>>({})
  const [inputError, setInputError] = useState<InputError | null>(null)
  const [rowNotice, setRowNotice] = useState<string | null>(null)

  const isImageInput = dataset.dataType === "이미지"
  // 이미지 입력은 DE 에 경로가 없어 연결 값이 있어도 막는다.
  const connected = binding !== null && !isImageInput
  const { serving, loadError, refresh, sleep } = useModelServing(connected ? binding.versionId : null)
  const prediction = useOnlinePredict(
    connected ? binding.versionId : null,
    connected ? binding.compositionId : null,
    serving?.state,
    refresh,
  )

  const busy = prediction.phase === "running" || prediction.phase === "waiting"
  const isDone = prediction.phase === "done"
  const currentStep = isDone ? 3 : busy ? 2 : 1
  const atRowLimit = inputRows.length >= ONLINE_MAX_ROWS
  const completedCount = isImageInput
    ? dataset.columns.filter((column) => values[column.name]?.trim().length > 0).length
    : inputRows.reduce(
        (count, row) =>
          count + dataset.columns.filter((column) => row[column.name]?.trim().length > 0).length,
        0
      )
  const totalInputCount = isImageInput
    ? dataset.columns.length
    : inputRows.length * dataset.columns.length
  const completionPercent = totalInputCount ? (completedCount / totalInputCount) * 100 : 0
  const isClassPrediction = dataset.task !== "OCR"
  const predictionItems = isClassPrediction
    ? dataset.distribution.map((item) => item.label)
    : model.outputItems
  const canRun = connected && !busy && inputRows.length > 0

  const runInference = () => {
    if (!canRun) return
    const built = buildRows(dataset.columns, inputRows)
    if (!built.ok) {
      setInputError(built.error)
      return
    }
    setInputError(null)
    prediction.run(built.rows)
  }

  const turnOff = async () => {
    const r = await sleep()
    if (r && r.kind === "ok") toast.info("모델을 끄는 중입니다")
    else if (r) toast.error(r.message)
  }

  const selectImageFile = (columnName: string, file?: File) => {
    if (!file) return
    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 선택할 수 있습니다")
      return
    }
    setSelectedFiles((current) => ({ ...current, [columnName]: file }))
    setValues((current) => ({ ...current, [columnName]: file.name }))
  }

  const updateRowValue = (rowIndex: number, columnName: string, value: string) => {
    setInputError(null)
    setInputRows((current) =>
      current.map((row, index) =>
        index === rowIndex ? { ...row, [columnName]: value } : row
      )
    )
  }

  const handleTablePaste = (
    event: React.ClipboardEvent<HTMLInputElement>,
    startRowIndex: number,
    startColumnIndex: number,
  ) => {
    const clipboardText = event.clipboardData.getData("text")
    const trimmedText = clipboardText.replace(/(?:\r?\n)+$/, "")
    const delimiter = trimmedText.includes("\t")
      ? "\t"
      : trimmedText.includes(",")
        ? ","
        : null
    const allRows = trimmedText
      .split(/\r?\n/)
      .map((row) => (delimiter ? row.split(delimiter) : [row]))

    const isMultiCellPaste = allRows.length > 1 || allRows[0]?.length > 1
    if (!isMultiCellPaste) return

    event.preventDefault()
    // 상한을 넘는 줄은 넣지 않는다.
    const fit = Math.max(ONLINE_MAX_ROWS - startRowIndex, 0)
    const pastedRows = allRows.slice(0, fit)
    const skipped = allRows.length - pastedRows.length
    setRowNotice(
      skipped > 0
        ? `한 번에 ${ONLINE_MAX_ROWS}줄까지만 넣을 수 있어 넘친 ${skipped}줄은 넣지 않았다.`
        : null
    )
    setInputError(null)
    setInputRows((current) => {
      const requiredRowCount = startRowIndex + pastedRows.length
      const nextRows = current.map((row) => ({ ...row }))

      while (nextRows.length < requiredRowCount) {
        nextRows.push({ ...emptyValues })
      }

      pastedRows.forEach((pastedRow, rowOffset) => {
        pastedRow.forEach((pastedValue, columnOffset) => {
          const column = dataset.columns[startColumnIndex + columnOffset]
          if (!column) return
          nextRows[startRowIndex + rowOffset][column.name] = String(pastedValue)
        })
      })

      return nextRows
    })
  }

  const addRow = () => {
    if (atRowLimit) return
    setRowNotice(null)
    setInputRows((current) => [...current, { ...emptyValues }])
  }

  const deleteSelectedRows = () => {
    if (!selectedRows.length) return
    setRowNotice(null)
    setInputRows((current) =>
      current.filter((_, index) => !selectedRows.includes(index))
    )
    setSelectedRows([])
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
            <div className="flex min-w-0 items-start gap-4">
              <div className="relative hidden size-16 shrink-0 overflow-hidden rounded-2xl border border-border bg-muted sm:block">
                <Image
                  src={getTaskThumbnail(model.task)}
                  alt=""
                  fill
                  priority
                  className="object-cover"
                  sizes="64px"
                />
              </div>
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Inference Test</Badge>
                  <Badge variant="secondary" className="font-mono">
                    {model.version}
                  </Badge>
                </div>
                <h1 className="text-balance text-2xl font-semibold tracking-tight md:text-3xl">
                  {model.name}
                </h1>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  연결된 데이터셋의 컬럼에 값을 입력해 모델의 추론 결과를 확인합니다.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/models/${model.id}`} />}
              >
                모델 상세
              </Button>
              <Button
                variant="destructive"
                onClick={() => void turnOff()}
                disabled={!connected || serving?.state !== "on"}
              >
                <Power />
                모델 끄기
              </Button>
            </div>
          </div>

          <Card size="sm">
            <CardContent className="py-1">
              {connected ? (
                <DeServingStatus
                  serving={serving}
                  loadError={loadError}
                  detail={`${model.framework} · ${model.architecture}`}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {model.framework} · {model.architecture}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {!connected && (
          <Alert data-testid="not-connected">
            <Info />
            <AlertTitle>이 모델은 아직 DE 에 연결되지 않았다</AlertTitle>
            <AlertDescription>
              입력 칸은 볼 수 있지만 실행할 수 없다. 연결되면 같은 화면에서 실행된다.
            </AlertDescription>
          </Alert>
        )}

        {isDone && prediction.response ? (
          <Card className="overflow-hidden">
            <div className="border-b border-border bg-background px-5 py-3.5 sm:px-6">
              <StepIndicator currentStep={3} />
            </div>
            <CardContent className="flex flex-col gap-4 py-6">
              <DePredictionResult inputRows={prediction.rows} response={prediction.response} />
              <div>
                <Button onClick={prediction.reset}>
                  <RotateCcw />
                  다른 값으로 다시 실행
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="border-b border-border bg-background px-5 py-3.5 sm:px-6">
              <StepIndicator currentStep={currentStep} />
            </div>

            <div className="border-b border-border bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-6 py-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-primary">
                    <Database className="size-4" />
                    {dataset.name}
                  </div>
                  <h2 className="text-xl font-semibold">
                    {dataset.dataType === "시계열"
                      ? "센서 측정값을 입력해주세요"
                      : "모델 입력값을 입력해주세요"}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    모델이 판단에 사용하는 입력값만 표시됩니다. 모든 항목을 입력하면 추론할 수 있습니다.
                  </p>
                </div>
                <div className="min-w-36 rounded-xl border border-primary/15 bg-background/80 px-4 py-3 shadow-sm">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">입력 완료</span>
                    <strong className="font-mono text-primary">
                      {completedCount} / {totalInputCount}
                    </strong>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${completionPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <CardContent className="flex flex-col gap-6 py-6">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
                <div className="min-w-0">
                  {isImageInput ? (
                    <div className="flex flex-col gap-3">
                      {dataset.columns.map((column, index) => {
                        const inputId = `inference-${column.name}`
                        const hasValue = values[column.name]?.trim().length > 0

                        return (
                          <div
                            key={column.name}
                            className={cn(
                              "grid gap-4 rounded-xl border p-4 transition-colors sm:grid-cols-[minmax(0,1fr)_240px] sm:items-center",
                              hasValue
                                ? "border-primary/30 bg-primary/[0.025]"
                                : "border-border bg-card"
                            )}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground">
                                {index + 1}
                              </span>
                              <div className="min-w-0">
                                <label htmlFor={inputId} className="flex flex-wrap items-center gap-2 font-semibold">
                                  {column.label}
                                  {column.required ? <span className="text-destructive">*</span> : null}
                                </label>
                                <p className="mt-0.5 font-mono text-xs text-muted-foreground">{column.name}</p>
                              </div>
                            </div>
                            <div>
                              <input
                                id={inputId}
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(event) => {
                                  selectImageFile(column.name, event.target.files?.[0])
                                  event.target.value = ""
                                }}
                              />
                              <label
                                htmlFor={inputId}
                                className={cn(
                                  "flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors",
                                  selectedFiles[column.name]
                                    ? "border-primary/40 bg-primary/5"
                                    : "border-border bg-background hover:border-primary/50 hover:bg-primary/5"
                                )}
                              >
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                  {selectedFiles[column.name] ? <FileImage className="size-5" /> : <UploadCloud className="size-5" />}
                                </span>
                                <span className="min-w-0">
                                  {selectedFiles[column.name] ? (
                                    <>
                                      <span className="block truncate text-sm font-semibold">{selectedFiles[column.name].name}</span>
                                      <span className="mt-0.5 block text-xs text-muted-foreground">
                                        {formatFileSize(selectedFiles[column.name].size)} · 클릭하여 변경
                                      </span>
                                    </>
                                  ) : (
                                    <span className="block text-sm font-semibold">이미지 파일 선택</span>
                                  )}
                                </span>
                              </label>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-border">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 px-4 py-3">
                        <div>
                          <span className="text-sm font-semibold">입력 데이터</span>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Excel 또는 스프레드시트에서 복사한 값을 셀에 붙여넣을 수 있습니다. 최대 {ONLINE_MAX_ROWS}줄.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={addRow} disabled={busy || atRowLimit}>
                            <Plus className="size-4" />
                            줄 추가
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={deleteSelectedRows} disabled={!selectedRows.length || busy}>
                            <Minus className="size-4" />
                            선택 줄 삭제
                          </Button>
                        </div>
                      </div>
                      {(atRowLimit || rowNotice) && (
                        <p role="status" data-testid="row-limit-notice" className="border-b border-border bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                          {rowNotice ?? `온라인 추론은 ${ONLINE_MAX_ROWS}줄까지만 입력할 수 있어 줄을 더 추가할 수 없다.`}
                        </p>
                      )}
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[680px] border-collapse text-sm">
                          <thead className="bg-muted/35">
                            <tr>
                              <th className="w-12 border-b border-r border-border px-3 py-3 text-center">
                                <input
                                  type="checkbox"
                                  aria-label="전체 줄 선택"
                                  checked={inputRows.length > 0 && selectedRows.length === inputRows.length}
                                  onChange={(event) =>
                                    setSelectedRows(event.target.checked ? inputRows.map((_, index) => index) : [])
                                  }
                                />
                              </th>
                              <th className="w-14 border-b border-r border-border px-3 py-3 text-center font-semibold">No.</th>
                              {dataset.columns.map((column) => (
                                <th key={column.name} className="min-w-44 border-b border-r border-border px-4 py-3 text-left last:border-r-0">
                                  <div className="font-semibold">
                                    {column.label}{column.unit ? ` (${column.unit})` : ""}
                                    {column.required ? <span className="ml-1 text-destructive">*</span> : null}
                                  </div>
                                  <div className="mt-1 font-mono text-xs font-normal text-muted-foreground">{column.name}</div>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {inputRows.map((row, rowIndex) => (
                              <tr key={rowIndex} className="bg-background">
                                <td className="border-b border-r border-border px-3 py-3 text-center">
                                  <input
                                    type="checkbox"
                                    aria-label={`${rowIndex + 1}번째 줄 선택`}
                                    checked={selectedRows.includes(rowIndex)}
                                    onChange={(event) =>
                                      setSelectedRows((current) =>
                                        event.target.checked
                                          ? [...current, rowIndex]
                                          : current.filter((index) => index !== rowIndex)
                                      )
                                    }
                                  />
                                </td>
                                <td className="border-b border-r border-border px-3 py-3 text-center font-mono text-muted-foreground">{rowIndex + 1}</td>
                                {dataset.columns.map((column, columnIndex) => (
                                  <td key={column.name} className="border-b border-r border-border p-2 last:border-r-0">
                                    <Input
                                      type={inputType(column)}
                                      step={column.type === "number" ? "any" : undefined}
                                      value={row[column.name] ?? ""}
                                      onChange={(event) => updateRowValue(rowIndex, column.name, event.target.value)}
                                      onPaste={(event) => handleTablePaste(event, rowIndex, columnIndex)}
                                      disabled={busy}
                                      aria-label={`${rowIndex + 1}번째 줄 ${column.label}`}
                                      aria-invalid={
                                        inputError && "row" in inputError && inputError.row === rowIndex && inputError.column === column.name
                                          ? true
                                          : undefined
                                      }
                                      placeholder="값 입력"
                                      className="h-10 min-w-36 bg-background"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                <aside className="h-fit rounded-xl border border-border bg-muted/25 p-5 lg:sticky lg:top-6">
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Target className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold">모델이 반환하는 결과</h3>
                      <p className="text-xs text-muted-foreground">
                        {isClassPrediction ? `정답 라벨 · ${dataset.classCount}개` : "출력 항목"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-col gap-2">
                    {predictionItems.map((item) => (
                      <div key={item} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
                        <span className="size-2 rounded-full bg-primary" />
                        {item}
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-xs leading-5 text-muted-foreground">
                    위 항목은 입력값이 아니라 모델이 입력 데이터를 분석해 반환하는 결과입니다.
                  </p>
                </aside>
              </div>

              {prediction.phase === "running" && (
                <Alert>
                  <LoaderCircle className="animate-spin" />
                  <AlertTitle>추론을 실행하고 있습니다</AlertTitle>
                </Alert>
              )}
              {prediction.phase === "waiting" && (
                <Alert data-testid="preparing">
                  <LoaderCircle className="animate-spin" />
                  <AlertTitle>
                    {prediction.wait?.code.startsWith("inference.model_")
                      ? "모델이 준비 중입니다"
                      : "잠시 기다리는 중입니다"}
                  </AlertTitle>
                  <AlertDescription>
                    {prediction.wait?.message} 최대 2분까지 기다립니다.
                  </AlertDescription>
                </Alert>
              )}
              {inputError && (
                <Alert variant="destructive" data-testid="input-error">
                  <AlertTitle>입력을 확인한다</AlertTitle>
                  <AlertDescription>{describeInputError(inputError, dataset.columns)}</AlertDescription>
                </Alert>
              )}
              {prediction.phase === "error" && prediction.error && (
                <Alert variant="destructive" data-testid="de-error">
                  <AlertTitle>추론에 실패했다</AlertTitle>
                  <AlertDescription>{prediction.error.message}</AlertDescription>
                </Alert>
              )}

              <Separator />

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`/models/${model.id}`} />}
                >
                  <ArrowLeft />
                  이전 단계
                </Button>
                <Button size="lg" onClick={runInference} disabled={!canRun}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <Play />}
                  입력값으로 추론하기
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
    </div>
  )
}
