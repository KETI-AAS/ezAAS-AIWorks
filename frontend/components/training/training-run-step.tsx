"use client"

import { useEffect, useState } from "react"

import { Card, CardContent } from "@/components/ui/card"
import type { SubmitMessage } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import type { Blocked } from "@/lib/training/blocked-reason"
import { datasetLabel } from "@/lib/training/choices"
import { countParam, intensityOf, type Intensity } from "@/lib/training/intensity"
import { paramFields } from "@/lib/training/params"
import type { TrainForm } from "@/lib/training/request-body"
import { firstErrorSub, SUB_STEPS, subIndex, type SubStep } from "@/lib/training/run-steps"
import { summaryLines } from "@/lib/training/run-summary"
import type { LockedContract } from "@/lib/training/train-contract"

import { RunBasis } from "./run-basis"
import { RunCriterion } from "./run-criterion"
import { RunFooter } from "./run-footer"
import { RunIntensity } from "./run-intensity"
import { RunProgress } from "./run-progress"
import { RunReview } from "./run-review"
import { RunSplit } from "./run-split"
import { RunSplitOptions } from "./run-split-options"
import { RunSubSteps } from "./run-sub-steps"
import type { DatasetSource } from "./train-dataset-field"

export type TrainingRunStepProps = {
  modelName: string
  form: TrainForm
  set: (patch: Partial<TrainForm>) => void
  errors: Record<string, string>
  datasets: DatasetSource
  locked: LockedContract
  list: TrainAlgorithmList
  // 정답 값 목록(분류일 때 계약이 줌). 없으면 null.
  labels: string[] | null
  jobId: number | null
  // 학습이 도는 중(잡이 있고 아직 안 끝남).
  running: boolean
  busy: boolean
  // 「학습 시작」 이 꺼진 까닭. null 이면 켜진다.
  blocked: Blocked | null
  message: SubmitMessage | null
  onSubmit: () => void
  onBack: () => void
  onFinished: (jobId: number) => void
}

function RunHead() {
  return (
    <div className="flex items-start gap-3 border-b border-border px-6 py-6">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">6</span>
      <div>
        <h2 className="text-xl font-semibold">모델 학습</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">고른 모델의 꼴 그대로 내 데이터로 다시 학습합니다. 설정을 하나씩 확인한 뒤 시작합니다.</p>
      </div>
    </div>
  )
}

function datasetText(source: DatasetSource, value: string): string | null {
  if (source.kind !== "list") return null
  const hit = source.items.find((d) => String(d.ai_ready_dataset_id) === value)
  return hit ? datasetLabel(hit) : null
}

// 6단계 「모델 학습」: 왼쪽 학습 설정(한 번에 하나) · 오른쪽 진행 상황 · 아래 단추 줄.
export function TrainingRunStep(p: TrainingRunStepProps) {
  const { form, set, errors, locked, running } = p
  // 강도 타일 선택은 화면 상태다. 처음에는 칸 값이 모두 기본이면 빠른, 아니면 정밀.
  const [mode, setMode] = useState<Intensity>(() => intensityOf(form, paramFields(locked.params), locked.algorithm))
  const [sub, setSub] = useState<SubStep>("data")
  // 넣기 검사에서 걸리면 그 칸이 있는 차례로 데려간다(안 보이는 칸의 오류가 없게).
  useEffect(() => {
    const hit = firstErrorSub(errors)
    if (hit !== null) setSub(hit)
  }, [errors])
  const common = { form, set, errors, disabled: running }
  const at = subIndex(sub)
  const prev = SUB_STEPS[at - 1]
  const next = SUB_STEPS[at + 1]
  // 지금 보이는 설정 하나.
  const on = (key: SubStep) => sub === key
  const shows = { data: on("data"), params: on("params"), split: on("split"), criterion: on("criterion"), summary: on("summary") }

  return (
    <Card className="overflow-hidden py-0" data-testid="train-run-step">
      <CardContent className="p-0">
        <RunHead />
        <div className="grid grid-cols-1 gap-6 px-5 py-5 lg:grid-cols-2">
          <section className="overflow-hidden rounded-xl border border-border">
            <div className="border-b border-border px-5 py-4">
              <h3 className="font-semibold">학습 설정</h3>
            </div>
            <RunSubSteps current={sub} onPick={setSub} />
            {shows.data && (
              <RunBasis modelName={p.modelName} datasets={p.datasets} dataset={form.dataset} onDataset={(v) => set({ dataset: v })} datasetError={errors.dataset} locked={locked} labels={p.labels} disabled={running} />
            )}
            {shows.params && <RunIntensity {...common} locked={locked} mode={mode} onMode={setMode} />}
            {shows.split && (
              <>
                <RunSplit {...common} />
                <RunSplitOptions {...common} list={p.list} />
              </>
            )}
            {shows.criterion && <RunCriterion {...common} locked={locked} list={p.list} />}
            {shows.summary && <RunReview form={form} mode={mode} algorithm={locked.algorithm} datasetText={datasetText(p.datasets, form.dataset)} onPick={setSub} />}
          </section>
          <RunProgress jobId={p.jobId} versionId={locked.versionId} algorithm={locked.algorithm} summary={summaryLines(form, mode, locked.algorithm, countParam(locked.algorithm))} onFinished={p.onFinished} />
        </div>
        <RunFooter
          running={running}
          busy={p.busy}
          blocked={p.blocked}
          jobId={p.jobId}
          message={p.message}
          onSubmit={p.onSubmit}
          onBack={p.onBack}
          prevSetting={prev ? { name: prev.name, go: () => setSub(prev.key) } : null}
          nextSetting={next ? { name: next.name, go: () => setSub(next.key) } : null}
        />
      </CardContent>
    </Card>
  )
}
