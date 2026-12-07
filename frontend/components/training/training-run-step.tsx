"use client"

import { useState } from "react"

import { Card, CardContent } from "@/components/ui/card"
import type { SubmitMessage } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import type { Blocked } from "@/lib/training/blocked-reason"
import { countParam, intensityOf, type Intensity } from "@/lib/training/intensity"
import { paramFields } from "@/lib/training/params"
import type { TrainForm } from "@/lib/training/request-body"
import { summaryLines } from "@/lib/training/run-summary"
import type { LockedContract } from "@/lib/training/train-contract"

import { RunAdvanced } from "./run-advanced"
import { RunBasis } from "./run-basis"
import { RunCriterion } from "./run-criterion"
import { RunFooter } from "./run-footer"
import { RunIntensity } from "./run-intensity"
import { RunProgress } from "./run-progress"
import { RunSplit } from "./run-split"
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
        <p className="mt-1 text-sm leading-6 text-muted-foreground">고른 모델의 꼴 그대로 내 데이터로 다시 학습합니다.</p>
      </div>
    </div>
  )
}

// 6단계 「모델 학습」: 왼쪽 학습 설정 · 오른쪽 진행 상황 · 아래 단추 줄(9월 판 틀).
export function TrainingRunStep(p: TrainingRunStepProps) {
  const { form, set, errors, locked, running } = p
  // 강도 타일 선택은 화면 상태다. 처음에는 칸 값이 모두 기본이면 빠른, 아니면 정밀.
  const [mode, setMode] = useState<Intensity>(() => intensityOf(form, paramFields(locked.params), locked.algorithm))
  const common = { form, set, errors, disabled: running }

  return (
    <Card className="overflow-hidden py-0" data-testid="train-run-step">
      <CardContent className="p-0">
        <RunHead />
        <div className="grid gap-6 px-5 py-5 lg:grid-cols-2">
          <section className="overflow-hidden rounded-xl border border-border">
            <div className="border-b border-border px-5 py-4">
              <h3 className="font-semibold">학습 설정</h3>
            </div>
            <RunBasis modelName={p.modelName} datasets={p.datasets} dataset={form.dataset} onDataset={(v) => set({ dataset: v })} datasetError={errors.dataset} locked={locked} labels={p.labels} disabled={running} />
            <RunIntensity {...common} locked={locked} mode={mode} onMode={setMode} />
            <RunSplit {...common} />
            <RunCriterion {...common} locked={locked} list={p.list} />
            <RunAdvanced {...common} locked={locked} list={p.list} />
          </section>
          <RunProgress jobId={p.jobId} versionId={locked.versionId} algorithm={locked.algorithm} summary={summaryLines(form, mode, locked.algorithm, countParam(locked.algorithm))} onFinished={p.onFinished} />
        </div>
        <RunFooter running={running} busy={p.busy} blocked={p.blocked} jobId={p.jobId} message={p.message} onSubmit={p.onSubmit} onBack={p.onBack} />
      </CardContent>
    </Card>
  )
}
