"use client"

import { Loader2 } from "lucide-react"
import { useEffect, useId, useMemo, useRef, useState } from "react"

import { TableInputCard, switchTab } from "@/components/works/inference-table/input-tabs"
import { TableNextSteps, TableResult } from "@/components/works/inference-table/result"
import { TableRunProgress } from "@/components/works/inference-table/run-progress"
import { DemoNote } from "@/components/works/primitives"
import type { InferenceTable, Model, ScreenFeature } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { initialRows, prepareInput, type InputState, type RunInput } from "@/lib/works/table-infer/fields"
import { inferencePort } from "@/lib/works/table-infer/port"
import { answerCheckOf, answerColumnOf } from "@/lib/works/table-infer/result"
import { idleView, isRunning, resumeJob, runTable, sleepModel, watchServing, type InferencePort, type RunView } from "@/lib/works/table-infer/run"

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
  const reasonId = useId()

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

  // 열면 서빙 상태를 읽고, 주소에 작업 번호가 있으면 그 작업을 다시 보인다(둘 다 읽기만). 견본은 저장해 둔 답뿐이라 하지 않는다.
  // 그사이 새 추론 · 끄기를 누르면 세대가 올라가 늦게 온 답은 버린다.
  // 열 때 한 번만 — 입력 명세를 새로 읽었다고 다시 돌면 그사이 새로 돌린 추론을 덮는다.
  useEffect(() => {
    if (mode !== "real" || !port) return
    const mine = (run.current += 1)
    const stale = () => run.current !== mine
    void watchServing(port, (patch) => !stale() && setView((now) => ({ ...now, ...patch })), stale)
    if (jobId === null) return
    // 작업 다시 보기는 서빙 상태를 모른다 — 위에서 읽은 칸은 남긴다.
    void resumeJob(port, jobId, spec.ai_model_version_id, (next) => setView((now) => ({ ...next, serving: now.serving, steps: now.steps, error: next.error ?? now.error })), stale)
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
    // 파일을 읽은 뒤에도 부른다 — 그때의 화면에서 고친다.
    setView((now) => {
      if (now.phase !== "done" && now.phase !== "failed") return now
      // 까닭을 남기고 되묻기를 그만둔 뒤라면 「켜는 중」 · 「끄는 중」 을 들고 가지 않는다.
      const gaveUp = now.error !== null && (now.serving === "waking" || now.serving === "sleeping")
      return { ...idleView, steps: now.steps, serving: gaveUp ? null : now.serving }
    })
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
  // 파일째로 못 보내는 CSV 는 누르기 전에 알리고 단추를 끈다. 다른 탭에서는 상관없다.
  const fileIssue = input.tab === "csv" ? (input.csv?.fileIssue ?? null) : null
  const reason = !port ? "추론 연결 아직 없음" : (fileIssue ?? (attempted && !prepared.ok ? prepared.reason : null))
  // 켜져 있다고 들었으면 결과가 없어도 끌 수 있게 둔다(견본은 결과 뒤에만).
  const nextSteps = result !== null || (mode === "real" && view.serving === "on")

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
            disabled={!port || running || fileIssue !== null}
            aria-describedby={fileIssue ? reasonId : undefined}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg signal-gradient text-base font-semibold text-primary-foreground transition-colors disabled:cursor-not-allowed disabled:bg-none disabled:shadow-none disabled:bg-muted disabled:text-muted-foreground"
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
          {reason ? (
            <p id={reasonId} role={fileIssue ? "alert" : undefined} className={fileIssue ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}>
              {reason}
            </p>
          ) : null}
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
        <TableResult
          fields={features}
          input={ran}
          result={result}
          check={ran ? answerCheckOf(extra.answerCheck, extra.baseline, ran.rows, result.predictions ?? []) : null}
          fileName={`${model.id}-result.csv`}
          modelName={model.name}
          answerColumn={answerColumn}
          classify={model.task === "Classification"}
        />
      ) : null}
      {nextSteps ? <TableNextSteps servingOn={view.serving === "on"} busy={running} onCsv={() => change(switchTab(features, input, "csv"))} onSleep={() => void sleep()} /> : null}
    </>
  )
}
