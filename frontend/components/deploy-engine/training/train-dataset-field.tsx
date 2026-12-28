"use client"

import type { ReadyDatasetItem } from "@/lib/deploy-engine/client"
import { datasetLabel } from "@/lib/training/choices"

import { Field, FieldInput, FieldSelect, useFieldControl } from "./train-fields"

// 고른 모델 판으로 만든 데이터셋만 고른다. 번호를 손으로 치는 길은 없다.
// idle: 모델 판을 아직 안 골랐다. loading 동안의 꺼진 칸은 testid 가 다르다(`train-dataset-loading`) — `train-dataset` 은 다 읽은 뒤의 목록만 가리킨다.
// empty: 그 판으로 만든 것이 없다. blocked: 엔진이 거를 근거를 안 줬다. fail: 목록을 못 읽었다.
export type DatasetSource =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "list"; items: ReadyDatasetItem[] }
  | { kind: "empty"; reason: string }
  | { kind: "blocked"; reason: string }
  | { kind: "fail"; message: string; code: string | null }

function Body({ source, value, onChange }: { source: DatasetSource; value: string; onChange: (v: string) => void }) {
  const field = useFieldControl()
  switch (source.kind) {
    case "idle":
      return <output {...field} className="block text-sm text-muted-foreground">모델을 고르면 그 모델 버전으로 만든 데이터셋을 불러옵니다.</output>
    case "loading":
      return <FieldInput data-testid="train-dataset-loading" aria-busy="true" value="데이터셋 목록을 읽는 중" disabled readOnly />
    case "list":
      return (
        <FieldSelect
          testId="train-dataset"
          value={value}
          onChange={onChange}
          choices={[
            { value: "", label: "고른다" },
            ...source.items.map((d) => ({ value: String(d.ai_ready_dataset_id), label: datasetLabel(d) })),
          ]}
        />
      )
    case "empty":
      return (
        <output {...field} className="block text-sm text-muted-foreground" data-testid="train-dataset-empty">
          {source.reason}
        </output>
      )
    case "blocked":
      return (
        <output {...field} className="block text-sm text-destructive" data-testid="train-dataset-error">
          {source.reason}
        </output>
      )
    case "fail":
      return (
        <output {...field} className="block text-sm text-destructive" data-testid="train-dataset-error">
          데이터셋 목록을 불러오지 못했습니다. {source.message}
          {source.code && <> ({source.code})</>}
        </output>
      )
  }
}

export function DatasetField({
  source,
  value,
  onChange,
  error,
}: {
  source: DatasetSource
  value: string
  onChange: (v: string) => void
  error?: string
}) {
  return (
    <Field label="데이터셋" engine="ai_ready_dataset_id" errorKey="dataset" error={error}>
      <Body source={source} value={value} onChange={onChange} />
    </Field>
  )
}
