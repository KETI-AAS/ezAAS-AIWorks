"use client"

import { Loader2 } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { TableInputCard, switchTab } from "@/components/works/inference-table/input-tabs"
import { TableNextSteps, TableResult } from "@/components/works/inference-table/result"
import { TableRunProgress } from "@/components/works/inference-table/run-progress"
import { DemoNote, NextAction } from "@/components/works/primitives"
import type { InferenceTable, Model, ScreenFeature } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { initialRows, prepareInput, rowsToJsonText, type InputState, type RunInput } from "@/lib/works/table-infer/fields"
import { inferencePort } from "@/lib/works/table-infer/port"
import { answerCheckOf } from "@/lib/works/table-infer/result"
import { idleView, isRunning, runTable, sleepModel, type InferencePort, type RunView } from "@/lib/works/table-infer/run"

const NO_FEATURES: ScreenFeature[] = []

export function TableWorkbench({ model, table, detailHref, mode }: { model: Model; table: InferenceTable; detailHref: string | null; mode: SourceKind }) {
  const { spec, extra } = table
  const features: ScreenFeature[] = spec.features ?? NO_FEATURES
  const baseline = extra.baseline?.rows ?? null
  const outputs = spec.output_contract?.outputs ?? []
  const answerColumn = outputs.length === 1 ? outputs[0].name : null

  const [input, setInput] = useState<InputState>(() => {
    const rows = initialRows(features, baseline)
    return { tab: "direct", rows, jsonText: rowsToJsonText(features, rows), csv: null }
  })
  const [attempted, setAttempted] = useState(false)
  const [view, setView] = useState<RunView>(idleView)
  const [ran, setRan] = useState<RunInput | null>(null)
  const run = useRef(0)

  // 다른 AI 로 옮기거나 화면을 떠나면 돌던 실행의 답을 버린다.
  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  // 어느 출처인지는 서버가 정해 mode 로 내려 준다. 견본은 저장해 둔 답, 실제는 DeployEngine 중계.
  const port: InferencePort | null = useMemo(() => inferencePort(mode, table), [mode, table])
  const prepared = useMemo(() => prepareInput(features, spec.limits, input), [features, spec.limits, input])
  const running = isRunning(view)

  const change = (next: InputState) => {
    setInput(next)
    if (view.phase === "done" || view.phase === "failed") setView({ ...idleView, steps: view.steps, serving: view.serving })
  }

  const start = () => {
    setAttempted(true)
    if (!port || !prepared.ok) return
    const mine = (run.current += 1)
    setRan(prepared.input)
    void runTable(port, prepared.input, view, setView, () => run.current !== mine)
  }

  const sleep = async () => {
    if (!port) return
    const mine = run.current
    const next = await sleepModel(port, view)
    if (run.current === mine) setView(next)
  }

  const result = view.phase === "done" ? view.result : null
  const reason = !port ? "추론 연결 아직 없음" : attempted && !prepared.ok ? prepared.reason : null

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <TableInputCard
          fields={features}
          state={input}
          prepared={prepared}
          attempted={attempted}
          baseline={baseline}
          sampleCsv={extra.sampleCsv}
          answerColumn={answerColumn}
          templateName={`${model.id}-input.csv`}
          disabled={running}
          onChange={change}
        />
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border lg:self-start">
          <button
            type="button"
            onClick={start}
            disabled={!port || running}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent text-base font-semibold text-accent-foreground transition-colors hover:bg-accent/85 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
          >
            {running ? (
              <>
                <Loader2 aria-hidden className="size-4 animate-spin" /> 실행 중
              </>
            ) : (
              "AI 실행하기"
            )}
          </button>
          {reason ? <p className="text-sm text-muted-foreground">{reason}</p> : null}
          {view.error ? (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {view.error}
            </p>
          ) : null}
          <TableRunProgress view={view} stages={extra.stages} expectedSeconds={extra.expectedReadySeconds} />
          {extra.note ? <DemoNote>{extra.note}</DemoNote> : null}
        </div>
      </div>

      {result && ran ? (
        <>
          <TableResult
            fields={features}
            input={ran}
            result={result}
            check={answerCheckOf(extra.answerCheck, extra.baseline, ran.rows, result.predictions ?? [])}
            fileName={`${model.id}-result.csv`}
          />
          <TableNextSteps
            modelId={model.id}
            detailHref={detailHref}
            servingOn={view.serving === "on"}
            onCsv={() => change(switchTab(features, input, "csv"))}
            onSleep={() => void sleep()}
          />
        </>
      ) : (
        <NextAction
          title="우리 라인 데이터로 더 정확하게 만들어 볼까요?"
          description={`${model.name}를 기반으로 내 데이터를 올려 추가 학습할 수 있어요.`}
          primary={{ href: detailHref ? `/training?model=${model.id}` : "/training", label: "내 데이터로 추가 학습" }}
          secondary={detailHref ? { href: detailHref, label: "AI 소개로 돌아가기" } : undefined}
        />
      )}
    </>
  )
}
