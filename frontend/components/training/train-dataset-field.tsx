"use client"

import type { ReadyDatasetItem } from "@/lib/de/client"
import { datasetLabel } from "@/lib/training/choices"

import { CONTROL, Field } from "./train-fields"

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

const PLAIN_HINT = "학습에 쓸 내 데이터입니다. 이 모델의 꼴로 만든 것만 보입니다."

function Body({ source, value, onChange }: { source: DatasetSource; value: string; onChange: (v: string) => void }) {
  switch (source.kind) {
    case "idle":
      return <p className="text-sm text-muted-foreground">모델을 고르면 그 모델 버전으로 만든 데이터셋을 불러옵니다.</p>
    case "loading":
      return <input className={CONTROL} data-testid="train-dataset-loading" aria-busy="true" value="데이터셋 목록을 읽는 중" disabled readOnly />
    case "list":
      return (
        <select className={CONTROL} data-testid="train-dataset" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">고른다</option>
          {source.items.map((d) => (
            <option key={d.ai_ready_dataset_id} value={String(d.ai_ready_dataset_id)}>
              {datasetLabel(d)}
            </option>
          ))}
        </select>
      )
    case "empty":
      return (
        <p className="text-sm text-muted-foreground" data-testid="train-dataset-empty">
          {source.reason}
        </p>
      )
    case "blocked":
      return (
        <p className="text-sm text-destructive" data-testid="train-dataset-error">
          {source.reason}
        </p>
      )
    case "fail":
      return (
        <p className="text-sm text-destructive" data-testid="train-dataset-error">
          데이터셋 목록을 불러오지 못했습니다. {source.message}
          {source.code && <> ({source.code})</>}
        </p>
      )
  }
}

export function DatasetField({
  source,
  value,
  onChange,
  error,
  plain = false,
}: {
  source: DatasetSource
  value: string
  onChange: (v: string) => void
  error?: string
  // 6단계 바탕 절: 엔진 칸 이름을 내지 않고 한 줄 설명을 곁에 둔다.
  plain?: boolean
}) {
  return (
    <Field
      label="데이터셋"
      engine={plain ? undefined : "ai_ready_dataset_id"}
      hint={plain ? PLAIN_HINT : undefined}
      errorKey="dataset"
      error={error}
    >
      <Body source={source} value={value} onChange={onChange} />
    </Field>
  )
}
