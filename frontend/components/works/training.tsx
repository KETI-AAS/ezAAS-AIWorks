"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { DataStep } from "@/components/works/training-steps/data-step"
import { ModelStep } from "@/components/works/training-steps/model-step"
import { PrepOverview, PrepReview } from "@/components/works/training-steps/prep-step"
import { ResultStep, type RegisterAction } from "@/components/works/training-steps/result-step"
import { TrainStep } from "@/components/works/training-steps/train-step"
import type { TrainingData, TrainRunSnapshot } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { laneOf } from "@/lib/works/inference-lane"
import { blockedReason } from "@/lib/works/train/blocked"
import { readFile, type FileRead } from "@/lib/works/train/file-read"
import { historyEntry, initialMapping, mappingRows, reachable, STEPS, type Mapping, type Step } from "@/lib/works/train/flow"
import { replayPort, type TrainPort } from "@/lib/works/train/replay"
import { isTerminal } from "@/lib/works/train/run-view"
import { buildBody, initialForm, type TrainForm } from "@/lib/works/train/settings"
import { saveTrainingHistory } from "@/lib/works/training-history"
import { recordTrainingCompletion } from "@/lib/works/training-usage"
import { setCurrentModel, useCurrentModelId } from "@/lib/works/work-context"

export function Training({ data, register }: { data: TrainingData; register: RegisterAction }) {
  const { models, datasets, defaultModelId } = data
  const getModel = (id: string) => models.find((m) => m.id === id)
  const params = useSearchParams()
  const router = useRouter()
  const [ctxId] = useCurrentModelId()
  const initialId = params.get("model") ?? ctxId ?? defaultModelId
  const [modelId, setModelId] = useState(getModel(initialId) ? initialId : defaultModelId)
  const model = getModel(modelId)!
  const info = data.info[model.id] ?? null
  const resultLink = params.get("view") === "result"
  const [step, setStep] = useState<Step>(resultLink ? "result" : params.get("model") ? "data" : "model")
  const [file, setFile] = useState<File | null>(null)
  const [read, setRead] = useState<FileRead | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [showPrepReview, setShowPrepReview] = useState(false)
  const [form, setForm] = useState<TrainForm>(() => initialForm(info))
  const [run, setRun] = useState<TrainRunSnapshot | null>(null)
  const port = useRef<TrainPort | null>(null)
  const picked = useRef<File | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [step])

  const clearRun = () => {
    port.current = null
    setRun(null)
  }

  const clearFile = () => {
    picked.current = null
    setFile(null)
    setRead(null)
    setMapping({})
    setShowPrepReview(false)
    clearRun()
  }

  const chooseModel = (id: string) => {
    if (id === model.id) return
    setModelId(id)
    setCurrentModel(id)
    clearFile()
    setForm(initialForm(data.info[id] ?? null))
  }

  const pickFile = (next: File) => {
    clearFile()
    picked.current = next
    setFile(next)
    readFile(next).then((result) => {
      if (picked.current !== next) return
      setRead(result)
      setMapping(initialMapping(info, result))
    })
  }

  const unmapped = mappingRows(info, mapping).filter((r) => r.role === "input" && !r.column).length
  const replay = data.replay[model.id] ?? null
  const blocked = blockedReason({ info, form, unmapped, canRun: replay !== null })
  const running = run !== null && !isTerminal(run.job.status)

  const start = () => {
    if (blocked || !info || !replay || run || !buildBody(info, form)) return
    port.current = replayPort(replay, info.datasets.find((d) => d.ai_ready_dataset_id === form.datasetId)?.name ?? null)
    setRun(port.current.start())
  }

  const readStatus = () => {
    if (!port.current || !running) return
    const next = port.current.read()
    setRun(next)
    if (next.job.status !== "succeeded") return
    // 완료로 읽힌 순간 한 번 — 이 뒤로는 running 이 아니라 다시 오지 않는다
    recordTrainingCompletion(model.id)
    const entry = historyEntry({ model, version: data.nextVersions[model.id], fileName: file?.name ?? "예시 데이터", form, algorithm: info?.contract.algorithm ?? null })
    if (entry) saveTrainingHistory(entry)
    setStep("result")
  }

  const cancel = () => {
    if (port.current && running) setRun(port.current.cancel())
  }

  const restart = () => {
    clearFile()
    setStep("data")
    router.replace(`/training?model=${model.id}`)
  }

  const stepIndex = STEPS.findIndex((s) => s.key === step)
  const prepProps = {
    fileName: file?.name ?? "",
    read,
    info,
    mapping,
    onMap: (name: string, column: string) => setMapping((prev) => ({ ...prev, [name]: column })),
    headingRef,
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8 px-4 py-10 md:px-8">
      <header className="flex flex-col gap-2">
        <p className="text-[15px] font-medium text-primary">내 데이터로 학습</p>
        <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">우리 현장에 맞는 AI를 만들어요</h1>
        <p className="text-lg text-muted-foreground">기존 AI 모델에 내 데이터를 추가로 학습시켜 새로운 모델을 만들어 보세요.</p>
      </header>

      <ol aria-label="학습 단계" className="grid grid-cols-5 gap-2">
        {STEPS.map((s, i) => {
          const current = s.key === step
          const done = i < stepIndex
          const can = reachable(s.key, { hasFile: file !== null, run, resultLink }) && !running
          return (
            <li key={s.key}>
              <button
                type="button"
                disabled={!can}
                onClick={() => setStep(s.key)}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex w-full flex-col items-start gap-1 border-t-4 pt-3 text-left disabled:cursor-not-allowed",
                  current ? "border-primary" : done ? "border-success" : "border-border",
                )}
              >
                <span className={cn("text-sm tabular-nums", done ? "text-success" : "text-muted-foreground")}>
                  STEP {i + 1}
                </span>
                <span className={cn("text-[15px] font-semibold", !current && !done && "text-muted-foreground")}>{s.label}</span>
              </button>
            </li>
          )
        })}
      </ol>

      {step === "model" ? (
        <ModelStep models={models} selectedId={model.id} onChoose={chooseModel} onNext={() => setStep("data")} headingRef={headingRef} />
      ) : null}

      {step === "data" ? (
        <DataStep lane={laneOf(model.dataType, null)} file={file} read={read} onPick={pickFile} onClear={clearFile} onNext={() => setStep("prep")} headingRef={headingRef} />
      ) : null}

      {step === "prep" && file && !showPrepReview ? (
        <PrepOverview {...prepProps} onBack={() => setStep("data")} onNext={() => {
          setShowPrepReview(true)
          requestAnimationFrame(() => headingRef.current?.focus())
        }} />
      ) : null}

      {step === "prep" && file && showPrepReview ? (
        <PrepReview {...prepProps} onBack={() => setStep("data")} onNext={() => setStep("train")} />
      ) : null}

      {step === "train" ? (
        <TrainStep
          model={model}
          dataset={datasets.find((d) => d.id === model.datasetId) ?? null}
          fileName={file?.name ?? null}
          info={info}
          form={form}
          onForm={setForm}
          blocked={blocked}
          run={run}
          onStart={start}
          onRead={readStatus}
          onCancel={cancel}
          onSettings={clearRun}
          onResult={() => setStep("result")}
          onGo={(to) => setStep(to)}
          headingRef={headingRef}
        />
      ) : null}

      {step === "result" ? (
        <ResultStep
          run={run}
          base={model}
          split={run ? form.split : null}
          exampleHref={data.exampleRunId === null ? null : `/training/runs/${data.exampleRunId}`}
          register={register}
          onRestart={restart}
          modelHref={data.replay[model.id] ? null : `/models/${model.id}`}
          headingRef={headingRef}
        />
      ) : null}
    </div>
  )
}
