"use client"

import { settleThenable } from "@/lib/inference/settle-thenable"
import { useEffect, useState, type ReactNode } from "react"
import { toast } from "sonner"

import { ContractBlocked } from "@/components/inference/contract-blocked"
import { InputStep } from "@/components/inference/input-step"
import { ModelHead } from "@/components/inference/model-head"
import { PastResults } from "@/components/inference/past-results"
import { ResultStep } from "@/components/inference/result-step"
import { RunStep } from "@/components/inference/run-step"
import { DeError } from "@/components/inference/run-status"
import { StepIndicator } from "@/components/inference/step-indicator"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useInputState } from "@/hooks/use-input-state"
import { useSendInput } from "@/hooks/use-send-input"
import { useWorkbenchRun } from "@/hooks/use-workbench-run"
import type { Binding } from "@/lib/de/bindings"
import { isTableContract, type ContractResult, type ContractProblem, type InferenceContract } from "@/lib/inference/contract"
import { nextSteps } from "@/lib/inference/next-steps"
import { stepOf } from "@/lib/inference/run-gate"
import type { SampleRows } from "@/lib/inference/sample-notes"
import type { Model } from "@/lib/registry-data"

type Props = {
  model: Pick<Model, "id" | "name">
  binding: Binding | null
  contract: ContractResult
  sampleRows?: Promise<SampleRows | null> | null
  // 학습으로 생긴 뒤 버전이면 「학습으로 생긴 버전 · 등록은 버전 N」 한 줄(0171)
  laterLine?: string | null
  // 입력 카드 띠 머리의 데이터셋 이름 · 상태 카드의 「프레임워크 · 알고리즘」 줄. 값이 없으면 그 줄을 숨긴다.
  datasetName?: string | null
  engineLine?: string | null
}

type Live = ReturnType<typeof useWorkbenchRun>
type StepsProps = {
  model: Props["model"]
  binding: Binding | null
  contract: InferenceContract
  notes: ContractProblem[]
  live: Live
  sampleRows?: Promise<SampleRows | null> | null
  datasetName: string | null
  onTurnOff: () => void
}

// 걸음 표시와 걸음 카드 하나. 걸음 ①②는 입력 카드(② 동안 잠김) + 진행 칸, ③ 은 결과 카드가 입력 카드 자리를 대신한다.
function Steps({ model, binding, contract, notes, live, sampleRows, datasetName, onTurnOff }: StepsProps) {
  const { run, adopted } = live
  const input = useInputState(contract.inputs)
  const { sent, gate, busy, onRun, onClear } = useSendInput({ run, input, inputs: contract.inputs, limits: live.limits, binding, clearAdopted: live.clearAdopted })
  // 「다른 값으로 다시 실행」 을 누른 실행. 새 실행이 시작되면(시작 시각이 바뀌면) 저절로 풀린다. 입력 · 보낸 값은 남는다.
  const [fold, setFold] = useState<{ startedAt: number | null } | null>(null)
  const step = stepOf(run.phase, fold !== null && fold.startedAt === run.startedAt)
  // 결과 카드의 「등록 때 기준 답과 같음」 이 맞댈 묶음 기준 입력 · 답(0255). 입력 카드가 이미 읽는 같은 약속을 기다린다.
  const [reference, setReference] = useState<SampleRows | null>(null)
  useEffect(() => {
    let live = true
    settleThenable(sampleRows, (v) => {
      if (live) setReference(v)
    })
    return () => {
      live = false
    }
  }, [sampleRows])
  const versionId = binding?.versionId ?? null
  // 작은 추론의 실패 글은 걸음 ① 의 실행 단추 위에. 큰 추론의 실패 · 취소는 진행 칸이 그린다.
  const notice = run.phase === "error" && run.error && run.job?.status !== "failed" ? <DeError error={run.error} /> : null
  const showRun = step === 2 || run.phase === "canceled" || (run.phase === "error" && run.job !== null)

  return (
    <TooltipProvider>
      <div className="rounded-2xl border border-border bg-background px-5 py-3.5">
        <StepIndicator currentStep={step} />
      </div>
      {step === 3 ? (
        <ResultStep
          run={run}
          contract={contract}
          versionId={versionId}
          sent={sent ?? (adopted ? { rows: adopted } : null)}
          reference={reference?.origin === "reference" ? reference : null}
          onRerun={() => setFold({ startedAt: run.startedAt })}
          next={nextSteps({ versionId, compositionId: binding?.compositionId ?? null, csv: isTableContract(contract), servingOn: live.serving?.state === "on" })}
          onNext={(id) => {
            if (id === "csv") {
              input.switchTab("csv")
              setFold({ startedAt: run.startedAt })
            } else if (id === "off") onTurnOff()
          }}
        />
      ) : (
        <InputStep
          modelId={model.id}
          contract={contract}
          notes={notes}
          datasetName={datasetName}
          input={input}
          gate={gate}
          busy={busy}
          serving={live.serving?.state === "on"}
          sampleRows={sampleRows}
          onRun={onRun}
          onClear={onClear}
          notice={notice}
          past={<PastResults run={run} contract={contract} versionId={versionId} />}
        />
      )}
      <RunStep run={run} show={showRun} wakeSteps={live.wakeSteps} />
    </TooltipProvider>
  )
}

function Frame({ versionId, children }: { versionId: number | null; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10" data-testid="inference-workbench" data-version-id={versionId ?? ""}>
      {children}
    </div>
  )
}

export function InferenceWorkbench({ model, binding, contract: result, sampleRows, laterLine = null, datasetName = null, engineLine = null }: Props) {
  const live = useWorkbenchRun(model, binding)
  const turnOff = async () => {
    const r = await live.sleep()
    if (r && r.kind === "ok") toast.info("모델을 끄는 중입니다")
    else if (r) toast.error(r.message)
  }

  return (
    <Frame versionId={binding?.versionId ?? null}>
      <ModelHead
        model={model}
        binding={binding}
        result={result}
        serving={live.serving}
        loadError={live.loadError}
        laterLine={laterLine}
        engineLine={engineLine}
        onTurnOff={() => void turnOff()}
      />
      {result.ok ? (
        <Steps model={model} binding={binding} contract={result.contract} notes={result.notes} live={live} sampleRows={sampleRows} datasetName={datasetName} onTurnOff={() => void turnOff()} />
      ) : (
        <ContractBlocked problems={result.problems} source={result.source} />
      )}
    </Frame>
  )
}
