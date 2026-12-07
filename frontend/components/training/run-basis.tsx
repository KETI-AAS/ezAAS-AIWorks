"use client"

import { Lock } from "lucide-react"

import { algorithmName, problemName } from "@/lib/training/korean-names"
import type { LockedContract } from "@/lib/training/train-contract"

import { DatasetField, type DatasetSource } from "./train-dataset-field"

function LockedRow({ label, value, hint, testid }: { label: string; value: string; hint: string; testid: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium" data-testid={testid}>
          {value}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
          <Lock className="size-3" aria-hidden="true" />
          바꿀 수 없음
        </span>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  )
}

// 정답 열 곁 글: 회귀는 숫자 하나, 분류는 계약의 분류 값 목록이 있으면 보인다.
function targetHint(locked: LockedContract, labels: string[] | null): string {
  if (locked.problemType === "regression") return "학습이 맞히려는 열입니다. 숫자 하나 · 라벨 없음."
  const list = labels !== null && labels.length > 0 ? ` 라벨: ${labels.join(" · ")}.` : ""
  return `학습이 맞히려는 열입니다. 모델이 정합니다.${list}`
}

// 「이 학습의 바탕」: 1단계에서 정해진 것(모델 · 잠긴 셋)과 고를 것(데이터셋).
export function RunBasis({
  modelName,
  datasets,
  dataset,
  onDataset,
  datasetError,
  locked,
  labels,
  disabled,
}: {
  modelName: string
  datasets: DatasetSource
  dataset: string
  onDataset: (v: string) => void
  datasetError?: string
  locked: LockedContract
  labels: string[] | null
  disabled: boolean
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-border bg-muted/20 px-5 py-5" data-testid="train-basis">
      <h4 className="font-semibold">이 학습의 바탕</h4>
      <div className="flex flex-col gap-0.5">
        <p className="text-sm">
          <span className="text-muted-foreground">모델 </span>
          <span className="font-medium" data-testid="train-basis-model">
            {modelName}
          </span>
        </p>
        <p className="text-xs leading-5 text-muted-foreground">1단계에서 고른 모델입니다. 바꾸려면 1단계로 돌아갑니다.</p>
      </div>
      <fieldset disabled={disabled} className="min-w-0 border-0 p-0">
        <DatasetField source={datasets} value={dataset} onChange={onDataset} error={datasetError} plain />
      </fieldset>
      <LockedRow label="알고리즘 (Algorithm)" value={algorithmName(locked.algorithm)} hint="모델이 정한 알고리즘이라 바꿀 수 없습니다." testid="train-algorithm" />
      <LockedRow label="문제 유형 (Problem type)" value={problemName(locked.problemType)} hint="맞히는 것이 분류인지 값인지입니다. 모델이 정합니다." testid="train-problem-type" />
      <LockedRow label="타깃 열 (Target)" value={locked.target} hint={targetHint(locked, labels)} testid="train-target" />
    </div>
  )
}
