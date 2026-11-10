"use client"

import type { ReadyDatasetItem } from "@/lib/de/client"

import { CONTROL, Field } from "./train-fields"

// list: 엔진이 준 목록에서 고른다. number: 목록을 받지 못해 번호로 받는다(까닭 한 줄).
export type DatasetSource =
  | { kind: "loading" }
  | { kind: "list"; items: ReadyDatasetItem[] }
  | { kind: "number"; reason: string }

const label = (d: ReadyDatasetItem) =>
  `${d.name} · ${d.version} · ${d.format} · ${d.record_count}행 · 번호 ${d.ai_ready_dataset_id}`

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
  const hint = source.kind === "number" ? source.reason : source.kind === "loading" ? "데이터셋 목록을 읽는 중" : undefined
  return (
    <Field label="데이터셋" engine="ai_ready_dataset_id" errorKey="dataset" error={error} hint={hint}>
      {source.kind === "list" ? (
        <select className={CONTROL} data-testid="train-dataset" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">고른다</option>
          {source.items.map((d) => (
            <option key={d.ai_ready_dataset_id} value={String(d.ai_ready_dataset_id)}>
              {label(d)}
            </option>
          ))}
        </select>
      ) : (
        <input
          className={CONTROL}
          data-testid="train-dataset"
          inputMode="numeric"
          value={value}
          disabled={source.kind === "loading"}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  )
}
