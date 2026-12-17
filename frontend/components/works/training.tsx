"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { DataStep } from "@/components/works/training-steps/data-step"
import { ModelStep } from "@/components/works/training-steps/model-step"
import { PrepReal } from "@/components/works/training-steps/prep-real"
import { PrepOverview, PrepReview } from "@/components/works/training-steps/prep-step"
import { ResultStep, type RegisterAction } from "@/components/works/training-steps/result-step"
import { TrainStep } from "@/components/works/training-steps/train-step"
import { usePrep } from "@/components/works/training-steps/use-prep"
import type { TrainingData, TrainRunSnapshot } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { cn } from "@/lib/utils"
import { laneOf } from "@/lib/works/inference-lane"
import { blockedReason } from "@/lib/works/train/blocked"
import { readFile, type FileRead } from "@/lib/works/train/file-read"
import { historyEntry, initialMapping, mappingRows, reachable, STEPS, type Mapping, type Step } from "@/lib/works/train/flow"
import { trainPort } from "@/lib/works/train/port"
import { prepPort } from "@/lib/works/train/prep-port"
import { chooseColumn, type PrepRow } from "@/lib/works/train/prep-rows"
import type { TrainPort, TrainResult } from "@/lib/works/train/replay"
import { isTerminal, type CompareBase } from "@/lib/works/train/run-view"
import { buildBody, initialForm, type TrainForm } from "@/lib/works/train/settings"
import { saveTrainingHistory } from "@/lib/works/training-history"
import { recordTrainingCompletion } from "@/lib/works/training-usage"
import { setCurrentModel, useCurrentModelId } from "@/lib/works/work-context"

type Problem = { code: string; message: string }

export function Training({ data, register, mode = "sample" }: { data: TrainingData; register: RegisterAction; mode?: SourceKind }) {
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
  // 실제 출처: 2 · 3단계는 DatasetEngine 에 올려 학습 데이터를 만든다. 견본은 브라우저에서 읽기만 한다.
  const real = mode === "real"
  const prep = usePrep()
  const [prepRows, setPrepRows] = useState<PrepRow[]>([])
  const [form, setForm] = useState<TrainForm>(() => initialForm(info))
  const [run, setRun] = useState<TrainRunSnapshot | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [stalled, setStalled] = useState(false)
  const [tick, setTick] = useState(0)
  const [cancelAsked, setCancelAsked] = useState(false)
  const port = useRef<TrainPort | null>(null)
  // 한 번 누르면 한 번만 보낸다 · 읽기가 겹치지 않는다 · 멈추기는 한 번만
  const starting = useRef(false)
  const reading = useRef(false)
  const canceling = useRef(false)
  const picked = useRef<File | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [step])

  const clearRun = () => {
    port.current = null
    starting.current = false
    reading.current = false
    canceling.current = false
    setCancelAsked(false)
    setProblem(null)
    setStalled(false)
    setRun(null)
  }

  const clearFile = () => {
    prep.attach(null)
    setPrepRows([])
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
    if (real) {
      prep.attach(prepPort("real", { real: { model: { id: model.id, versionId: catalogModelVersion(model.id), task: model.task ?? null } }, sample: { info, fileName: next.name } }))
      prep.run((from) => from.ingest(next))
    }
  }

  // 올리기가 끝났으면 3단계에 들어와 있는 동안 짝 맞추기를 시작한다(한 번 · 막히면 다시 하기 단추로).
  useEffect(() => {
    if (real && step === "prep" && prep.state.stage === "ingested" && prep.state.running === null && prep.state.problem === null) prep.run((from) => from.map())
    // prep.run 은 렌더마다 새로 만들어지지만 같은 ref 를 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [real, step, prep.state])

  // 엔진이 보낸 짝 줄을 사람이 고쳐 볼 수 있게 가져온다. 학습 데이터가 만들어지면 그 번호가 4단계 학습에 쓰는 데이터셋이다.
  useEffect(() => setPrepRows(prep.state.rows), [prep.state.rows])
  const madeId = prep.state.dataset?.id ?? null
  useEffect(() => {
    if (real) setForm((f) => (f.datasetId === madeId ? f : { ...f, datasetId: madeId }))
  }, [real, madeId])

  const unmapped = mappingRows(info, mapping).filter((r) => r.role === "input" && !r.column).length
  const replay = data.replay[model.id] ?? null
  // 견본은 저장해 둔 기록이 있어야 하고, 실제는 엔진이 받는다.
  const blocked = blockedReason({ info, form, unmapped: real ? 0 : unmapped, canRun: real || replay !== null, dataset: real ? "made" : "pick" })
  const running = run !== null && !isTerminal(run.job.status)

  // 이 포트가 아직 지금 포트일 때만 받아 쓴다(설정을 바꾸거나 모델을 바꾸면 늦게 온 답은 버린다). 못 받으면 까닭을 남긴다.
  const take = (from: TrainPort, result: TrainResult): TrainRunSnapshot | null => {
    if (port.current !== from) return null
    if (result.kind === "ok") {
      setProblem(null)
      return result.data
    }
    setProblem({ code: result.code, message: result.message })
    return null
  }

  const start = async () => {
    const body = info ? buildBody(info, form) : null
    const datasetName = real ? (prep.state.dataset?.name ?? null) : (info?.datasets.find((d) => d.ai_ready_dataset_id === form.datasetId)?.name ?? null)
    const next = body ? trainPort(mode, { replay, body, datasetName }) : null
    if (blocked || !next || run || starting.current) return
    starting.current = true
    port.current = next
    const result = await next.start()
    starting.current = false
    const first = take(next, result)
    if (first) setRun(first)
    else if (port.current === next) port.current = null
  }

  const readStatus = async () => {
    const from = port.current
    if (!from || !running || reading.current) return
    reading.current = true
    const result = await from.read()
    reading.current = false
    const next = take(from, result)
    // 엔진이 거절한 오류는 알아서 다시 읽지 않는다(단추로는 읽을 수 있다). 기다리라는 답 · 연결 끊김은 계속 읽는다.
    setStalled(result.kind === "error")
    setTick((n) => n + 1)
    if (!next) return
    setRun(next)
    if (next.job.status !== "succeeded") return
    // 완료로 읽힌 순간 한 번 — 읽기가 겹치지 않고, 이 뒤로는 running 이 아니라 다시 오지 않는다.
    // 마이페이지 기록과 사용 횟수는 이 브라우저에 쌓는 견본 쪽 기록이다.
    if (mode === "sample") {
      recordTrainingCompletion(model.id)
      const entry = historyEntry({ model, version: data.nextVersions[model.id], fileName: file?.name ?? "예시 데이터", form, algorithm: info?.contract.algorithm ?? null })
      if (entry) saveTrainingHistory(entry)
    }
    setStep("result")
  }

  // 포트가 쉬는 법을 주면(실제) 끝날 때까지 그 간격으로 스스로 다시 읽는다. 타이머는 포트 쪽에 있다.
  const again = useRef(readStatus)
  again.current = readStatus
  useEffect(() => {
    const from = port.current
    if (!running || stalled || !from?.pause) return
    let live = true
    from.pause().then(() => {
      if (live && port.current === from) void again.current()
    })
    return () => {
      live = false
    }
  }, [running, stalled, tick])

  const cancel = async () => {
    const from = port.current
    if (!from || !running || canceling.current) return
    canceling.current = true
    setCancelAsked(true)
    const next = take(from, await from.cancel())
    if (next) setRun(next)
    else if (port.current === from) {
      // 멈추기를 보내지 못했으면 다시 누를 수 있게 둔다.
      canceling.current = false
      setCancelAsked(false)
    }
  }

  const restart = () => {
    clearFile()
    setStep("data")
    router.replace(`/training?model=${model.id}`)
  }

  // 기존 모델의 점수는 등록 서비스의 모델 상세 지표다. 지표를 등록하지 않은 모델이면 맞대지 않는다.
  const compareBase: CompareBase = { metrics: model.metrics, measured: model.metricsMeasured !== false, versionId: catalogModelVersion(model.id) }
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
        <DataStep lane={laneOf(model.dataType, null)} file={file} read={read} live={real ? prep.state : null} onPick={pickFile} onClear={clearFile} onNext={() => setStep("prep")} headingRef={headingRef} />
      ) : null}

      {step === "prep" && file && real ? (
        <PrepReal
          fileName={file.name}
          state={prep.state}
          rows={prepRows}
          onChoose={(inputId, column) => setPrepRows((rows) => rows.map((r) => (r.inputId === inputId ? chooseColumn(r, column) : r)))}
          onRetry={() => prep.run((from) => from.map())}
          onGenerate={(how) => prep.run((from) => from.generate(prepRows, how))}
          onBack={() => setStep("data")}
          onNext={() => setStep("train")}
          headingRef={headingRef}
        />
      ) : null}

      {step === "prep" && file && !real && !showPrepReview ? (
        <PrepOverview {...prepProps} onBack={() => setStep("data")} onNext={() => {
          setShowPrepReview(true)
          requestAnimationFrame(() => headingRef.current?.focus())
        }} />
      ) : null}

      {step === "prep" && file && !real && showPrepReview ? (
        <PrepReview {...prepProps} onBack={() => setStep("data")} onNext={() => setStep("train")} />
      ) : null}

      {step === "train" ? (
        <TrainStep
          model={model}
          dataset={datasets.find((d) => d.id === model.datasetId) ?? null}
          fileName={file?.name ?? null}
          info={info}
          made={real ? (prep.state.dataset ?? null) : undefined}
          form={form}
          onForm={setForm}
          blocked={blocked}
          run={run}
          onStart={start}
          onRead={readStatus}
          onCancel={cancel}
          onSettings={clearRun}
          problem={problem}
          canceling={cancelAsked}
          onResult={() => setStep("result")}
          onGo={(to) => setStep(to)}
          headingRef={headingRef}
        />
      ) : null}

      {step === "result" ? (
        <ResultStep
          run={run}
          base={model}
          compare={compareBase}
          directions={info?.metrics ?? []}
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
