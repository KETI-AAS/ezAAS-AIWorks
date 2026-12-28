"use client"

import { Loader2 } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { TableInputCard, switchTab } from "@/components/works/inference-table/input-tabs"
import { TableNextSteps, TableResult } from "@/components/works/inference-table/result"
import { TableRunProgress } from "@/components/works/inference-table/run-progress"
import { DemoNote } from "@/components/works/primitives"
import type { InferenceTable, Model, ScreenFeature } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { initialRows, prepareInput, type InputState, type RunInput } from "@/lib/works/table-infer/fields"
import { inferencePort } from "@/lib/works/table-infer/port"
import { answerCheckOf, answerColumnOf } from "@/lib/works/table-infer/result"
import { idleView, isRunning, resumeJob, runTable, sleepModel, type InferencePort, type RunView } from "@/lib/works/table-infer/run"

const NO_FEATURES: ScreenFeature[] = []

export function TableWorkbench({ model, table, mode, jobId = null, target = null }: { model: Model; table: InferenceTable; mode: SourceKind; jobId?: number | null; target?: string | null }) {
  const { spec, extra } = table
  const features: ScreenFeature[] = spec.features ?? NO_FEATURES
  const baseline = extra.baseline?.rows ?? null
  const outputs = spec.output_contract?.outputs ?? []
  const answerColumn = answerColumnOf(outputs, target)

  const [input, setInput] = useState<InputState>(() => {
    const rows = initialRows(features, baseline)
    return { tab: "direct", rows, csv: null }
  })
  const [attempted, setAttempted] = useState(false)
  const [view, setView] = useState<RunView>(idleView)
  const [ran, setRan] = useState<RunInput | null>(null)
  const run = useRef(0)

  // 다른 모델 화면으로 가거나 화면을 떠나면 돌던 추론의 답을 버린다.
  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  // 어느 출처인지는 서버가 정해 mode 로 내려 준다. 견본은 저장해 둔 답, 실제는 DeployEngine 중계.
  const port: InferencePort | null = useMemo(() => inferencePort(mode, table), [mode, table])
  const prepared = useMemo(() => prepareInput(features, spec.limits, input, table.compositionId), [features, spec.limits, input, table.compositionId])
  const running = isRunning(view)

  // 주소에 작업 번호가 있으면 그 작업을 다시 보인다(읽기만). 견본은 작업이 없어 무시한다.
  // 열 때 한 번만 — 입력 명세를 새로 읽었다고 다시 돌면 그사이 새로 돌린 추론을 덮는다.
  useEffect(() => {
    if (mode !== "real" || !port || jobId === null) return
    const mine = (run.current += 1)
    void resumeJob(port, jobId, spec.ai_model_version_id, setView, () => run.current !== mine)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 돌고 있는 동안 경과 시간을 다시 그린다. 시계도 1초마다 부르기도 포트가 준다(이 파일에는 타이머가 없다).
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    if (!port || !running) return
    setNow(port.now())
    return port.watch(() => setNow(port.now()))
  }, [port, running])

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
    const mine = (run.current += 1)
    const stale = () => run.current !== mine
    // 끄는 사이에 입력이 바뀌어도 옛 결과가 되살아나지 않게, 지금 화면에 서빙 상태 칸만 덧씌운다.
    const apply = (next: RunView) => {
      if (!stale()) setView((now) => ({ ...now, steps: next.steps, serving: next.serving, error: next.error, errorCode: next.errorCode }))
    }
    apply(await sleepModel(port, view, apply, stale))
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
                <Loader2 aria-hidden className="size-4 animate-spin" /> 추론 중…
              </>
            ) : view.phase === "done" || view.phase === "failed" ? (
              "다시 추론하기"
            ) : (
              "추론하기"
            )}
          </button>
          {reason ? <p className="text-sm text-muted-foreground">{reason}</p> : null}
          {view.error ? (
            <p role="alert" data-error-code={view.errorCode ?? undefined} className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {view.error}
            </p>
          ) : null}
          <TableRunProgress view={view} now={running ? now : null} expectedSeconds={extra.expectedReadySeconds} />
          {extra.note ? <DemoNote>{extra.note}</DemoNote> : null}
        </div>
      </div>

      {/* ran 이 없는데 결과가 있으면 다시 연 작업이다 — 넣은 값이 없으니 예측만 보인다. */}
      {result ? (
        <>
          <TableResult
            fields={features}
            input={ran}
            result={result}
            check={ran ? answerCheckOf(extra.answerCheck, extra.baseline, ran.rows, result.predictions ?? []) : null}
            fileName={`${model.id}-result.csv`}
            answerColumn={answerColumn}
            classify={model.task === "Classification"}
          />
          <TableNextSteps servingOn={view.serving === "on"} onCsv={() => change(switchTab(features, input, "csv"))} onSleep={() => void sleep()} />
        </>
      ) : null}
    </>
  )
}
