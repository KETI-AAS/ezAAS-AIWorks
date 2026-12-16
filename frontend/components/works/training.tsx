"use client"

import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, Check, CheckCircle2, Database, FileUp, Filter, Loader2, RotateCcw, Rows3, Search, Sparkles, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { DemoNote, KeyValues, NextAction, StatusTag, TechDetails } from "@/components/works/primitives"
import type { Model, TrainingData, TrainingScore } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { saveTrainingHistory } from "@/lib/works/training-history"
import { recordTrainingCompletion } from "@/lib/works/training-usage"
import { setCurrentModel, useCurrentModelId } from "@/lib/works/work-context"
import { useCaseOf } from "@/lib/works/plain"
import { DATA_CATEGORY_BY_TYPE, DETAIL_TYPES_BY_CATEGORY, TASK_TYPES } from "@/lib/works/register-fields"

type Step = "model" | "data" | "prep" | "train" | "result"
type SplitRatio = [number, number, number]
type DataFile = { name: string; summary: string; source?: File }
type PrepItem = { id: string; title: string; detail: string; kind: "auto" | "review"; choice?: "keep" | "exclude" }

const STEPS: { key: Step; label: string }[] = [
  { key: "model", label: "모델 선택" },
  { key: "data", label: "데이터 업로드" },
  { key: "prep", label: "자동 전처리" },
  { key: "train", label: "추가 학습" },
  { key: "result", label: "학습 결과" },
]

const MODEL_FILTER_CLASS = "h-11 min-w-0 rounded-lg border border-border bg-card px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

const isImageModel = (m: Model) => m.dataType === "이미지" || m.task !== "Anomaly Detection"

function prepItemsFor(model: Model, mappingRows: TrainingData["mappingRows"]): PrepItem[] {
  if (isImageModel(model)) {
    return [
      { id: "resize", kind: "auto", title: "사진 크기를 AI가 받는 크기로 맞췄어요", detail: "1,260장 모두 AI 입력 크기에 맞게 조정" },
      { id: "label", kind: "auto", title: "라벨 형식을 학습용으로 바꿨어요", detail: "COCO 형식 → 학습용 형식 자동 변환" },
      { id: "dup", kind: "auto", title: "똑같은 사진 9장을 뺐어요", detail: "중복된 사진은 학습에 도움이 되지 않아요" },
      { id: "nolabel", kind: "review", title: "라벨이 없는 사진이 6장 있어요", detail: "결함 표시가 없는 사진이에요. 양품이라면 유지, 아니라면 빼 주세요." },
      { id: "blur", kind: "review", title: "흐린 사진이 14장 있어요", detail: "초점이 맞지 않은 사진은 결함을 잘못 배울 수 있어요." },
    ]
  }
  return mappingRows.map((r) => ({
    id: r.column,
    kind: r.status === "auto" ? "auto" : "review",
    choice: r.status === "excluded" ? "exclude" : undefined,
    title: r.status === "auto" ? `${r.column} 열을 '${r.meaning}'(으)로 연결했어요` : `${r.column} 열이 '${r.meaning}'이 맞나요?`,
    detail: `확신 ${Math.round(r.confidence * 100)}% · ${r.type}`,
  }))
}

export function Training({ data }: { data: TrainingData }) {
  const { models, datasets, defaultModelId, mappingRows, logLines } = data
  const getModel = (id: string) => models.find((m) => m.id === id)
  const params = useSearchParams()
  const router = useRouter()
  const [ctxId] = useCurrentModelId()
  const initialId = params.get("model") ?? ctxId ?? defaultModelId
  const [modelId, setModelId] = useState(getModel(initialId) ? initialId : defaultModelId)
  const model = getModel(modelId)!
  const dataset = datasets.find((d) => d.id === model.datasetId)
  const [modelQuery, setModelQuery] = useState("")
  const [modelTask, setModelTask] = useState("")
  const [modelDataType, setModelDataType] = useState("")
  const searchTerm = modelQuery.trim().toLowerCase()
  const filteredModels = models.filter((m) =>
    (!modelTask || m.task === modelTask) &&
    (!modelDataType || DATA_CATEGORY_BY_TYPE[m.dataType] === modelDataType) &&
    (!searchTerm || [m.name, ...m.tags].join(" ").toLowerCase().includes(searchTerm)),
  )
  const canProceedWithModel = filteredModels.some((m) => m.id === modelId)
  const [step, setStep] = useState<Step>(params.get("view") === "result" ? "result" : params.get("model") ? "data" : "model")
  const [file, setFile] = useState<DataFile | null>(
    params.get("view") === "result" ? { name: "line2_exterior_1124.zip", summary: "사진 1,260장 · 라벨 포함" } : null,
  )
  const [items, setItems] = useState<PrepItem[]>(() =>
    prepItemsFor(model, mappingRows).map((i) => (params.get("view") === "result" && i.kind === "review" ? { ...i, choice: "keep" } : i)),
  )
  const [showPrepReview, setShowPrepReview] = useState(params.get("view") === "result")
  const [mode, setMode] = useState<"quick" | "precise">("quick")
  const [epoch, setEpoch] = useState(40)
  const [splitRatio, setSplitRatio] = useState<SplitRatio>([70, 20, 10])
  const [progress, setProgress] = useState(params.get("view") === "result" ? 100 : 0)
  const [running, setRunning] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current)
  }, [])

  useEffect(() => {
    headingRef.current?.focus()
  }, [step])

  const chooseModel = (id: string) => {
    setModelId(id)
    setCurrentModel(id)
    setFile(null)
    setItems(prepItemsFor(getModel(id)!, mappingRows))
    setProgress(0)
  }

  const pending = items.filter((i) => i.kind === "review" && !i.choice).length
  const splitTotal = splitRatio.reduce((sum, value) => sum + value, 0)
  const splitValid = splitTotal === 100 && splitRatio.every((value) => Number.isInteger(value) && value >= 5 && value <= 90)
  const stepIndex = STEPS.findIndex((s) => s.key === step)
  const reachable = (s: Step) => {
    const i = STEPS.findIndex((x) => x.key === s)
    if (i <= 1) return true
    if (i === 2) return Boolean(file)
    if (i === 3) return Boolean(file) && pending === 0
    return progress >= 100
  }

  const start = () => {
    if (!splitValid || running) return
    setRunning(true)
    setProgress(0)
    const total = mode === "quick" ? 60 : 60 + epoch
    let tick = 0
    timer.current = setInterval(() => {
      tick += 1
      setProgress(Math.min(100, Math.round((tick / total) * 100)))
      if (tick >= total) {
        if (timer.current) clearInterval(timer.current)
        recordTrainingCompletion(model.id)
        saveTrainingHistory({
          modelId: model.id,
          modelName: model.name,
          version: data.nextVersions[model.id],
          fileName: file?.name ?? "예시 데이터",
          mode,
          epoch: mode === "quick" ? 10 : epoch,
          splitRatio,
        })
        setRunning(false)
        setStep("result")
      }
    }, 60)
  }

  const stop = () => {
    if (timer.current) clearInterval(timer.current)
    setRunning(false)
    setProgress(0)
  }

  const restart = () => {
    stop()
    setFile(null)
    setItems(prepItemsFor(model, mappingRows))
    setStep("data")
    router.replace(`/training?model=${model.id}`)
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
          const can = reachable(s.key) && !running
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
        <section aria-labelledby="t-model" className="flex flex-col gap-5">
          <h2 ref={headingRef} tabIndex={-1} id="t-model" className="text-2xl font-bold outline-none">
            학습할 AI 모델을 선택해 주세요.
          </h2>
          <div className="flex flex-col gap-2">
            <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <label className="relative">
                <span className="sr-only">모델명 또는 키워드 검색</span>
                <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} placeholder="모델명 또는 키워드 검색" className={cn(MODEL_FILTER_CLASS, "w-full pl-9")} />
              </label>
              <select aria-label="적용 Task" value={modelTask} onChange={(e) => setModelTask(e.target.value)} className={MODEL_FILTER_CLASS}>
                <option value="">적용 Task 전체</option>
                {TASK_TYPES.map((task) => <option key={task}>{task}</option>)}
              </select>
              <select aria-label="데이터 유형" value={modelDataType} onChange={(e) => setModelDataType(e.target.value)} className={MODEL_FILTER_CLASS}>
                <option value="">데이터 유형 전체</option>
                {Object.keys(DETAIL_TYPES_BY_CATEGORY).map((dataType) => <option key={dataType}>{dataType}</option>)}
              </select>
            </div>
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {filteredModels.length ? `학습 가능한 모델 ${filteredModels.length}개` : "검색 조건에 맞는 모델이 없어요."}
            </p>
          </div>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredModels.map((m) => {
              const selected = m.id === model.id
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => chooseModel(m.id)}
                    aria-pressed={selected}
                    className={cn(
                      "flex w-full items-center gap-4 rounded-2xl bg-card p-4 text-left ring-1 transition",
                      selected ? "ring-2 ring-primary" : "ring-border hover:ring-foreground/30",
                    )}
                  >
                    <Image src={m.image || "/placeholder.svg"} alt="" width={120} height={90} className="h-16 w-24 rounded-lg object-cover" />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm text-primary">{useCaseOf(m.task).problem}</span>
                      <span className="font-semibold leading-snug">{m.name}</span>
                    </span>
                    {selected ? <CheckCircle2 aria-hidden className="ml-auto size-5 shrink-0 text-primary" /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canProceedWithModel}
              onClick={() => setStep("data")}
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              다음: 데이터 업로드 <ArrowRight aria-hidden className="size-4" />
            </button>
          </div>
        </section>
      ) : null}

      {step === "data" ? (
        <DataStep
          model={model}
          file={file}
          headingRef={headingRef}
          onFile={(f) => {
            setFile(f)
            setItems(prepItemsFor(model, mappingRows))
            setShowPrepReview(false)
          }}
          onNext={() => setStep("prep")}
        />
      ) : null}

      {step === "prep" && file && !showPrepReview ? (
        <PreprocessingOverview file={file} items={items} headingRef={headingRef} onBack={() => setStep("data")} onNext={() => {
          setShowPrepReview(true)
          requestAnimationFrame(() => headingRef.current?.focus())
        }} />
      ) : null}

      {step === "prep" && file && showPrepReview ? (
        <section aria-labelledby="t-prep" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h2 ref={headingRef} tabIndex={-1} id="t-prep" className="text-2xl font-bold outline-none">
                {file.name}을(를) 학습할 수 있게 정리했어요
              </h2>
              <p className="text-[15px] text-muted-foreground">
                대부분은 자동으로 처리했어요. {pending > 0 ? `${pending}가지만 직접 골라 주세요.` : "직접 확인할 것도 모두 끝났어요."}
              </p>
            </div>

            {items.some((i) => i.kind === "review") ? (
              <div className="flex flex-col gap-3">
                <h3 className="flex items-center gap-2 text-lg font-semibold">
                  <AlertTriangle aria-hidden className="size-5 text-warning" /> 확인이 필요해요
                </h3>
                <ul className="flex flex-col gap-3">
                  {items
                    .filter((i) => i.kind === "review")
                    .map((i) => (
                      <li
                        key={i.id}
                        className={cn(
                          "flex flex-col gap-4 rounded-2xl p-5 md:flex-row md:items-center md:justify-between",
                          i.choice ? "bg-card ring-1 ring-border" : "bg-warning/12 ring-2 ring-warning/50",
                        )}
                      >
                        <div className="flex flex-col gap-1">
                          <p className="text-base font-semibold">{i.title}</p>
                          <p className="text-[15px] text-muted-foreground">{i.detail}</p>
                        </div>
                        <div role="group" aria-label={`${i.title} 처리 방법`} className="flex shrink-0 gap-2">
                          {(["keep", "exclude"] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              aria-pressed={i.choice === c}
                              onClick={() => setItems((prev) => prev.map((p) => (p.id === i.id ? { ...p, choice: c } : p)))}
                              className={cn(
                                "rounded-lg px-4 py-2.5 text-[15px] font-semibold ring-1",
                                i.choice === c ? "bg-foreground text-background ring-foreground" : "bg-card ring-border hover:bg-muted",
                              )}
                            >
                              {c === "keep" ? (isImageModel(model) ? "그대로 쓰기" : "맞아요") : "빼기"}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col gap-3">
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Sparkles aria-hidden className="size-5 text-primary" /> 자동으로 처리했어요
              </h3>
              <ul className="grid gap-2 md:grid-cols-2">
                {items
                  .filter((i) => i.kind === "auto")
                  .map((i) => (
                    <li key={i.id} className="flex items-start gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                      <span className="flex flex-col gap-0.5">
                        <span className="text-[15px] font-medium">{i.title}</span>
                        <span className="text-sm text-muted-foreground">{i.detail}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          </div>

          <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
            <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border">
              <h3 className="text-lg font-semibold">정리 결과</h3>
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[
                  { k: "자동 처리", v: items.filter((i) => i.kind === "auto").length },
                  { k: "확인 남음", v: pending },
                  { k: "뺀 항목", v: items.filter((i) => i.choice === "exclude").length },
                ].map((s) => (
                  <div key={s.k} className="flex flex-col gap-1 rounded-lg bg-muted/60 p-3">
                    <dt className="text-sm text-muted-foreground">{s.k}</dt>
                    <dd className="text-2xl font-bold tabular-nums">{s.v}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                disabled={pending > 0}
                onClick={() => setStep("train")}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                다음: 추가 학습 <ArrowRight aria-hidden className="size-4" />
              </button>
              <button type="button" onClick={() => setStep("data")} className="text-[15px] font-medium text-primary hover:underline">
                다른 파일 올리기
              </button>
            </div>
            <DemoNote>데모 환경이에요. 정리 항목은 예시이며 실제 파일 내용을 읽지 않았어요.</DemoNote>
          </aside>
        </section>
      ) : null}

      {step === "train" ? (
        <section aria-labelledby="t-train" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
            <h2 ref={headingRef} tabIndex={-1} id="t-train" className="text-2xl font-bold outline-none">
              {running ? "AI가 내 데이터를 배우고 있어요" : progress >= 100 ? "학습이 끝났어요" : "어떻게 학습할까요?"}
            </h2>
            {!running && progress < 100 ? (
              <div className="flex flex-col gap-5">
                <div role="radiogroup" aria-label="학습 방식" className="grid gap-3 md:grid-cols-2">
                  {[
                    { k: "quick" as const, t: "빠른 학습", d: "10 Epoch로 먼저 결과를 확인해요." },
                    { k: "precise" as const, t: "정밀 학습", d: "반복 횟수를 직접 정해 더 오래 학습해요." },
                  ].map((o) => (
                    <button
                      key={o.k}
                      type="button"
                      role="radio"
                      aria-checked={mode === o.k}
                      onClick={() => setMode(o.k)}
                      className={cn(
                        "flex flex-col gap-1 rounded-xl p-5 text-left ring-1",
                        mode === o.k ? "bg-secondary ring-2 ring-primary" : "ring-border hover:bg-muted",
                      )}
                    >
                      <span className="text-lg font-semibold">{o.t}</span>
                      <span className="text-[15px] text-muted-foreground">{o.d}</span>
                    </button>
                  ))}
                </div>
                {mode === "precise" ? (
                  <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-5">
                    <div className="flex items-center justify-between gap-4">
                      <label htmlFor="training-epoch" className="font-semibold">Epoch 설정</label>
                      <output htmlFor="training-epoch" className="rounded-lg bg-card px-3 py-1 text-lg font-bold tabular-nums text-primary">{epoch}</output>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">전체 학습 데이터를 몇 번 반복해서 학습할지 정해요.</p>
                    <input id="training-epoch" type="range" min={20} max={100} step={10} value={epoch} onChange={(event) => setEpoch(Number(event.target.value))} className="mt-5 w-full accent-primary" />
                    <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>20 Epoch</span><span>100 Epoch</span></div>
                  </div>
                ) : null}
                <div className="rounded-xl border border-border p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">데이터 분할 비율</h3>
                    <span className={cn("text-sm font-semibold tabular-nums", splitValid ? "text-primary" : "text-destructive")}>합계 {splitTotal}%</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">학습·검증·평가에 사용할 비율을 정해 주세요. 각 항목은 최소 5%, 합계는 100%여야 해요.</p>
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {[
                      { label: "Train · 학습", index: 0 },
                      { label: "Val · 검증", index: 1 },
                      { label: "Test · 평가", index: 2 },
                    ].map(({ label, index }) => (
                      <label key={label} className="flex flex-col gap-2 text-sm font-medium">
                        {label}
                        <span className="flex items-center rounded-lg border border-input bg-card pr-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                          <input
                            type="number"
                            min={5}
                            max={90}
                            step={1}
                            value={splitRatio[index]}
                            onChange={(event) => setSplitRatio((current) => current.map((value, position) => position === index ? Number(event.target.value) : value) as SplitRatio)}
                            aria-invalid={splitRatio[index] < 5 || splitRatio[index] > 90}
                            className="min-w-0 w-full bg-transparent px-3 py-2.5 text-right text-base font-semibold tabular-nums outline-none"
                          />
                          <span className="text-muted-foreground">%</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div aria-hidden className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-muted">
                    {splitValid ? <>
                      <span className="bg-primary" style={{ width: `${splitRatio[0]}%` }} />
                      <span className="bg-primary/60" style={{ width: `${splitRatio[1]}%` }} />
                      <span className="bg-primary/25" style={{ width: `${splitRatio[2]}%` }} />
                    </> : null}
                  </div>
                  {!splitValid ? <p role="alert" className="mt-3 text-sm text-destructive">각 항목을 5~90%로 입력하고 합계를 100%로 맞춰 주세요.</p> : null}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4" aria-live="polite">
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-medium">
                    {logLines[Math.min(Math.floor((progress / 100) * (logLines.length - 1)), logLines.length - 1)]}
                  </span>
                  <span className="text-4xl font-bold tabular-nums">{progress}%</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
                </div>
                <p className="text-[15px] text-muted-foreground">학습 {splitRatio[0]}% · 검증 {splitRatio[1]}% · 평가 {splitRatio[2]}%로 데이터를 나눠 사용해요.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {running ? (
                <button type="button" onClick={stop} className="rounded-lg border border-border px-5 py-3 font-semibold hover:bg-muted">
                  학습 멈추기
                </button>
              ) : (
                <button
                  type="button"
                  onClick={start}
                  disabled={!splitValid}
                  className="h-12 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
                >
                  {splitValid ? "학습 시작" : "분할 비율을 확인해 주세요"}
                </button>
              )}
            </div>
          </div>
          <aside className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
              <h3 className="text-lg font-semibold">이렇게 학습해요</h3>
              <KeyValues
                items={[
                  { label: "바탕 AI", value: `${model.name} ${model.version}` },
                  { label: "내 데이터", value: `${file?.name} · ${file?.summary}` },
                  { label: "기본 데이터", value: dataset?.name ?? "-" },
                  { label: "새 버전", value: data.nextVersions[model.id] },
                ]}
              />
            </div>
            <TechDetails title="학습 설정 (기술 정보)" hint="방식, 반복 횟수, 분할 비율">
              <KeyValues
                items={[
                  { label: "방식", value: "Fine-tuning" },
                  { label: "학습 방식", value: mode === "quick" ? "빠른 학습" : "정밀 학습" },
                  { label: "Epoch", value: String(mode === "quick" ? 10 : epoch) },
                  { label: "Train / Val / Test", value: splitRatio.map((value) => `${value}%`).join(" / ") },
                  { label: "학습률", value: "Auto" },
                ]}
              />
            </TechDetails>
            <DemoNote>데모 환경이에요. 실제 학습은 진행되지 않고 진행 표시만 보여 줘요.</DemoNote>
          </aside>
        </section>
      ) : null}

      {step === "result" ? <ResultStep model={model} score={data.scores[model.id] ?? null} version={data.nextVersions[model.id]} performanceMetrics={data.performanceMetrics} fileName={file?.name ?? "line2_exterior_1124.zip"} mode={mode} epoch={mode === "quick" ? 10 : epoch} splitRatio={splitRatio} headingRef={headingRef} onRestart={restart} /> : null}
    </div>
  )
}

function parseCsvPreview(text: string, complete: boolean) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false

  for (let i = 0; i < text.length && rows.length < 6; i++) {
    const char = text[i]
    if (char === '"' && (quoted || cell === "")) {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else {
        quoted = !quoted
      }
    } else if (!quoted && char === ",") {
      row.push(cell)
      cell = ""
    } else if (!quoted && (char === "\n" || char === "\r")) {
      rows.push([...row, cell])
      row = []
      cell = ""
      if (char === "\r" && text[i + 1] === "\n") i++
    } else {
      cell += char
    }
  }
  if (complete && !quoted && rows.length < 6 && (row.length || cell)) rows.push([...row, cell])
  return rows
}

function CsvPreviewTable({ rows }: { rows: string[][] }) {
  const [header, ...records] = rows
  const columnCount = Math.max(...rows.map((row) => row.length))
  const columns = Array.from({ length: columnCount }, (_, index) => header[index] || `열 ${index + 1}`)

  return (
    <div role="region" aria-label="원본 CSV 미리보기" tabIndex={0} className="overflow-x-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-primary">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-border bg-secondary text-secondary-foreground">
          <tr>
            <th scope="col" className="px-3 py-2.5 text-center font-semibold">행</th>
            {columns.map((column, index) => (
              <th key={index} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border tabular-nums">
          {records.map((record, index) => (
            <tr key={index} className="even:bg-muted/30 hover:bg-secondary/50">
              <th scope="row" className="px-3 py-2.5 text-center font-medium text-muted-foreground">{index + 1}</th>
              {columns.map((_, columnIndex) => (
                <td key={columnIndex} className="whitespace-pre px-4 py-2.5">
                  {record[columnIndex] || <span className="text-muted-foreground" aria-label="빈 값">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PreprocessingOverview({ file, items, headingRef, onBack, onNext }: {
  file: DataFile
  items: PrepItem[]
  headingRef: React.RefObject<HTMLHeadingElement | null>
  onBack: () => void
  onNext: () => void
}) {
  const [preview, setPreview] = useState<string[][] | null>(null)
  const [selectedStage, setSelectedStage] = useState(0)
  useEffect(() => {
    const source = file.source
    if (!source || !file.name.toLowerCase().endsWith(".csv")) return
    let active = true
    const sample = source.slice(0, 64 * 1024)
    sample.text().then(
      (text) => { if (active) setPreview(parseCsvPreview(text, sample.size === source.size)) },
      () => { if (active) setPreview([]) },
    )
    return () => { active = false }
  }, [file])
  const automatic = items.filter((item) => item.kind === "auto")
  const needsReview = items.filter((item) => item.kind === "review")
  const panels = [
    { title: "원본 확인", heading: "원본 CSV · 처음 5행", icon: Database, lines: [] },
    { title: "기본 데이터 정리", heading: "기본 정리 작업", icon: Sparkles, lines: automatic.map((item) => item.title) },
    { title: "정리 결과 확인", heading: "정리 결과 예시", icon: Filter, lines: automatic.map((item) => item.detail) },
    { title: "AI 모델 입력에 맞추기", heading: "모델 입력 변환 계획 예시", icon: Rows3, lines: needsReview.map((item) => item.title) },
  ]
  const panel = panels[selectedStage]
  const previousPanel = panels[selectedStage - 1]
  const nextPanel = panels[selectedStage + 1]
  const previewRows = Array.isArray(preview) ? preview : null
  return (
    <section aria-labelledby="t-prep-overview" className="overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex items-start gap-3 border-b border-border px-6 py-6">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">3</span>
        <div>
          <h2 id="t-prep-overview" ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">자동 전처리</h2>
          <p className="mt-1 text-sm text-muted-foreground">CSV 원본을 확인하고, 정리 결과와 모델 입력 계획을 예시로 살펴봐요.</p>
        </div>
      </header>
      <div className="space-y-4 px-6 py-5">
        <ol className="flex flex-col xl:flex-row" aria-label="전처리 흐름">
          {panels.map(({ title, icon: Icon }, index) => (
            <li key={title} className="flex min-w-0 flex-1 flex-col xl:flex-row xl:items-center">
              <button type="button" aria-expanded={selectedStage === index} aria-controls={selectedStage === index ? "preprocessing-preview-detail" : undefined} onClick={() => setSelectedStage(index)}
                className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-xl border p-3 text-left text-sm font-semibold hover:bg-muted/40", selectedStage === index ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border")}>
                <Icon aria-hidden className="size-4 shrink-0 text-primary" /> {title}
              </button>
              {index < panels.length - 1 && (
                <>
                  <ArrowDown aria-hidden className="my-1 size-4 self-center text-muted-foreground xl:hidden" />
                  <ArrowRight aria-hidden className="mx-1 hidden size-4 shrink-0 text-muted-foreground xl:block" />
                </>
              )}
            </li>
          ))}
        </ol>
        <div id="preprocessing-preview-detail" className="space-y-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{selectedStage === 0 && !file.name.toLowerCase().endsWith(".csv") ? "원본 파일" : panel.heading}</h3>
          {selectedStage === 0 ? (
            <>
              <p className="break-all text-sm text-muted-foreground">{file.name}</p>
              {previewRows?.length ? <CsvPreviewTable rows={previewRows} /> : previewRows ? (
                <p className="text-sm text-muted-foreground">표시할 수 있는 CSV 행이 없어요.</p>
              ) : null}
            </>
          ) : panel.lines.length ? (
            <ul className="list-disc space-y-2 pl-5 text-sm">
              {panel.lines.map((line, index) => <li key={index}>{line}</li>)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">표시할 항목이 없어요.</p>}
        </div>
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-5">
        <button type="button" onClick={previousPanel ? () => setSelectedStage(selectedStage - 1) : onBack} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> 이전: {previousPanel?.title ?? "데이터 업로드"}
        </button>
        <button type="button" onClick={nextPanel ? () => setSelectedStage(selectedStage + 1) : onNext} className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          다음: {nextPanel?.title ?? "정리 항목 확인"} <ArrowRight aria-hidden className="size-4" />
        </button>
      </footer>
    </section>
  )
}

function DataStep({
  model,
  file,
  onFile,
  onNext,
  headingRef,
}: {
  model: Model
  file: DataFile | null
  onFile: (f: DataFile | null) => void
  onNext: () => void
  headingRef: React.RefObject<HTMLHeadingElement | null>
}) {
  const image = isImageModel(model)
  const ref = useRef<HTMLInputElement>(null)
  const take = (f: File | undefined) => {
    if (!f) return
    onFile({ name: f.name, summary: `${(f.size / 1e6).toFixed(1)} MB`, source: f })
  }
  return (
    <section aria-labelledby="t-data" className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <h2 ref={headingRef} tabIndex={-1} id="t-data" className="text-2xl font-bold outline-none">
          우리 라인에서 모은 {image ? "사진" : "기록"}을 올려 주세요
        </h2>
        {file ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-success/10 p-6">
            <span className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 aria-hidden className="size-5" /> 파일을 받았어요
            </span>
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-xl font-semibold">{file.name}</span>
                <span className="text-[15px] text-muted-foreground">{file.summary}</span>
              </span>
              <button type="button" onClick={() => onFile(null)} aria-label="파일 빼기" className="rounded-md p-2 hover:bg-card">
                <X aria-hidden className="size-5" />
              </button>
            </span>
            <button
              type="button"
              onClick={onNext}
              className="inline-flex h-12 items-center justify-center gap-2 self-start rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90"
            >
              다음: 자동 전처리 <ArrowRight aria-hidden className="size-4" />
            </button>
          </div>
        ) : (
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-5 rounded-2xl border-2 border-dashed border-border bg-card p-8 text-center">
            <FileUp aria-hidden className="size-10 text-primary" />
            <p className="text-lg font-semibold">학습 데이터 파일을 고르세요</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => ref.current?.click()} className="rounded-lg border border-border px-5 py-3 font-semibold hover:bg-muted">
                내 파일 고르기
              </button>
            </div>
            <input ref={ref} type="file" className="sr-only" aria-label="학습 데이터 선택" onChange={(e) => take(e.target.files?.[0])} />
          </div>
        )}
      </div>
      <aside className="flex flex-col gap-4 rounded-2xl bg-secondary p-6">
        <h3 className="text-lg font-semibold text-primary">어떤 데이터가 필요한가요?</h3>
        <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
          {(image
            ? [
                "검사 카메라로 찍은 사진을 올려 주세요.",
                "결함이 있는 사진에는 어디가 결함인지 표시(라벨)가 있으면 좋아요.",
                "크기나 라벨 형식이 달라도 자동으로 맞춰 드려요.",
              ]
            : [
                "센서 기록이 담긴 파일을 올려 주세요.",
                "불량 여부처럼 맞혀야 할 값이 담긴 열이 필요해요.",
                "열 이름이 달라도 의미를 찾아 자동으로 연결해 드려요.",
              ]
          ).map((t) => (
            <li key={t} className="flex gap-2">
              <Check aria-hidden className="mt-1 size-4 shrink-0 text-primary" /> {t}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">파일은 데모 환경에서 서버로 보내지지 않아요.</p>
      </aside>
    </section>
  )
}

function ResultStep({
  model,
  score,
  version,
  performanceMetrics,
  fileName,
  mode,
  epoch,
  splitRatio,
  onRestart,
  headingRef,
}: {
  model: Model
  score: TrainingScore | null
  version: string
  performanceMetrics: TrainingData["performanceMetrics"]
  fileName: string
  mode: "quick" | "precise"
  epoch: number
  splitRatio: SplitRatio
  onRestart: () => void
  headingRef: React.RefObject<HTMLHeadingElement | null>
}) {
  return (
    <section aria-labelledby="t-result" className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
          <StatusTag tone="success">학습 완료</StatusTag>
          <h2 ref={headingRef} tabIndex={-1} id="t-result" className="text-3xl font-bold leading-tight text-balance outline-none">
            {model.name} {version}이(가) 만들어졌어요
          </h2>
          <p className="text-lg leading-relaxed text-pretty">
            {fileName}로 추가 학습했어요. 따로 떼어 둔 내 데이터로 시험해 보니 기존 버전보다 조금 더 잘 맞혔어요.
          </p>
          <p className="text-sm font-medium text-primary">{mode === "quick" ? "빠른 학습" : "정밀 학습"} · {epoch} Epoch</p>
          <p className="text-sm text-muted-foreground">데이터 분할: Train {splitRatio[0]}% · Val {splitRatio[1]}% · Test {splitRatio[2]}%</p>
          <div className="mt-2 grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1 rounded-xl bg-muted/60 p-5">
              <span className="text-sm text-muted-foreground">기존 {model.version}</span>
              <span className="text-4xl font-bold tabular-nums text-muted-foreground">{score ? (score.base * 100).toFixed(1) : "아직 없음"}</span>
            </div>
            <div className="flex flex-col gap-1 rounded-xl bg-success/10 p-5">
              <span className="text-sm text-success">새 {version}</span>
              <span className="text-4xl font-bold tabular-nums">{score ? (score.next * 100).toFixed(1) : "아직 없음"}</span>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {score ? <>숫자는 100점 만점 기준 {score.label} 점수예요. 데모용 예시 값이며 실제 학습 결과가 아닙니다.</> : "점수는 아직 없음"}
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-2xl bg-secondary p-6">
            <h3 className="text-lg font-semibold text-primary">이 결과를 어떻게 봐야 하나요?</h3>
            <ul className="flex flex-col gap-2 text-[15px] leading-relaxed">
              <li>점수가 올랐다는 건 우리 라인 사진에서 결함을 더 잘 찾았다는 뜻이에요.</li>
              <li>점수만으로 판단하기보다 실제 사진을 몇 장 넣어 결과를 눈으로 확인해 보세요.</li>
              <li>현장에 쓰기 전에는 놓친 결함이 없는지 사람이 함께 점검하는 것이 좋아요.</li>
            </ul>
          </div>
          <DemoNote>새 버전은 데모 화면에서만 보이며 Model Hub에 저장되지 않아요.</DemoNote>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center gap-2 self-start rounded-lg border border-border bg-card px-4 py-2.5 font-medium hover:bg-muted"
          >
            <RotateCcw aria-hidden className="size-4" /> 다른 데이터로 다시 학습
          </button>
        </div>
      </div>
      <NextAction
        title="내 학습 기록을 확인해 보세요"
        description="이번 데모 학습의 모델과 설정을 마이페이지에서 다시 볼 수 있어요."
        primary={{ href: "/my", label: "마이페이지에서 보기" }}
        secondary={{ href: `/models/${model.id}`, label: "기본 모델 보기" }}
      />
      <TechDetails title="세부 성능 지표 (기술 정보)" hint="Precision, Recall, F1 등 · 예시 값">
        <table className="w-full text-left text-[15px]">
          <thead>
            <tr className="text-sm text-muted-foreground">
              <th className="py-2 font-medium">지표</th>
              <th className="py-2 font-medium">기존</th>
              <th className="py-2 font-medium">새 버전</th>
            </tr>
          </thead>
          <tbody>
            {(performanceMetrics ?? []).map((m) => (
              <tr key={m.label} className="border-t border-border">
                <td className="py-2">{m.label}</td>
                <td className="py-2 tabular-nums">{m.base.toFixed(3)}</td>
                <td className="py-2 font-semibold tabular-nums">{m.next.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {performanceMetrics === null ? <p className="py-2 text-[15px] text-muted-foreground">아직 없음</p> : null}
      </TechDetails>
      <p className="text-sm text-muted-foreground">
        다른 AI도 살펴보려면{" "}
        <Link href="/models" className="font-medium text-primary hover:underline">
          AI 찾아보기
        </Link>
        로 가세요.
      </p>
    </section>
  )
}
