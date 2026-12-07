"use client"

import Link from "next/link"

import { useLongList } from "@/components/ui/long-list"
import type { TrainContractState } from "@/hooks/use-train-contract"
import type { TrainContractView } from "@/lib/de/client"
import type { TrainingDatasetInfo } from "@/lib/register/training-dataset-line"
import { reasonFix } from "@/lib/training/blocked-reason"
import { algorithmName, dtypeName, problemName } from "@/lib/training/korean-names"
import { contractView } from "@/lib/training/train-contract"

import { CONTROL, Field } from "./train-fields"

// 서버가 넘긴 「올린 모델」 행에서 화면에 쓰는 칸만.
export type ModelChoice = {
  composition: number
  versionId: number
  name: string
  versionLabel: string | null
  // 등록 행의 「학습 데이터셋으로 이어졌나」(0245). 없으면 모른다.
  trainingDataset?: TrainingDatasetInfo | null
}
// rows 가 null 이면 등록 서비스에 닿지 못한 것이다.
export type ModelChoices = { rows: ModelChoice[] | null }

export function modelBlockReason(choices: ModelChoices): string | null {
  if (choices.rows === null) return "등록 서버에 연결하지 못했습니다."
  if (choices.rows.length === 0) return "등록한 모델이 없습니다. 자산 등록에서 먼저 등록하세요."
  return null
}

const label = (m: ModelChoice) => `${m.name} · ${m.versionLabel ?? "버전 이름 없음"} · 짝 ${m.composition}`

export function ModelPicker({
  choices,
  value,
  onChange,
  error,
}: {
  choices: ModelChoices
  value: string
  onChange: (v: string) => void
  error?: string
}) {
  const reason = modelBlockReason(choices)
  return (
    <div className="flex flex-col gap-3">
      <Field label="모델(짝) 고르기" engine="aas_composition_id" errorKey="composition" error={error}>
        <select
          className={CONTROL}
          data-testid="train-composition"
          value={value}
          disabled={reason !== null}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">고른다</option>
          {(choices.rows ?? []).map((m) => (
            <option key={m.composition} value={String(m.composition)}>
              {label(m)}
            </option>
          ))}
        </select>
      </Field>
      {reason && (
        <p className="text-sm text-destructive" data-testid="train-model-block">
          {reason}{" "}
          <Link href="/register" className="underline">
            자산 등록으로 가기
          </Link>
        </p>
      )}
    </div>
  )
}

const MISSING = "정보 없음"

export function ModelContract({ state }: { state: TrainContractState }) {
  return (
    <section className="rounded-lg border border-border p-3 text-sm" data-testid="train-model-contract">
      <h3 className="font-medium">학습 스키마 (Training schema)</h3>
      {state.kind === "idle" && <p className="text-muted-foreground">모델을 고르면 그 모델의 학습 스키마를 불러옵니다.</p>}
      {state.kind === "loading" && <p className="text-muted-foreground">불러오는 중</p>}
      {state.kind === "fail" && (
        <p className="text-destructive" data-testid="train-contract-error">
          학습 스키마를 불러오지 못했습니다. {state.message}
          {state.code && <> ({state.code})</>}
        </p>
      )}
      {state.kind === "ok" && <ContractBody view={state.view} />}
    </section>
  )
}

function ContractBody({ view }: { view: TrainContractView }) {
  const c = contractView(view)
  const features = useLongList(c.features)
  return (
    <div className="flex flex-col gap-1">
      {c.simulated && (
        <p className="text-xs text-muted-foreground" data-testid="train-contract-simulated">
          예시 결과(실제 모델 값 아님)
        </p>
      )}
      <p data-testid="train-contract-trainable" data-trainable={String(c.trainable)}>
        {c.trainable ? "학습할 수 있습니다" : "학습할 수 없습니다"}
      </p>
      {c.reason !== null && (
        <p>
          이유 <code data-testid="train-contract-reason">{c.reason}</code> —{" "}
          <span data-testid="train-contract-reason-text">{c.reasonText}</span>
        </p>
      )}
      {c.reason !== null && (
        <p className="text-muted-foreground" data-testid="train-contract-reason-fix">
          {reasonFix(c.reason).fix}
        </p>
      )}
      <details className="mt-1" data-testid="train-contract-more">
        <summary className="cursor-pointer text-xs text-muted-foreground">자세히 — 알고리즘 · 문제 유형 · 타깃 열 · 라벨 · 피처 열 {c.features.length}개</summary>
        <div className="mt-1 flex flex-col gap-1">
      <p>
        알고리즘: <span data-testid="train-contract-algorithm">{c.algorithm === null ? MISSING : algorithmName(c.algorithm)}</span>
      </p>
      <p>
        문제 유형: <span data-testid="train-contract-problem-type">{c.problemType === null ? MISSING : problemName(c.problemType)}</span>
      </p>
      <p>
        타깃 열: <span data-testid="train-contract-target">{c.target ?? MISSING}</span>
      </p>
      <p>
        라벨: <span data-testid="train-contract-labels">{c.labels === null ? MISSING : c.labels.join(" · ")}</span>
      </p>
      <p>피처 열 {c.features.length}개</p>
      <ol className="list-decimal pl-5">
        {features.shown.map((f) => (
          <li key={f.order} data-testid="train-contract-feature" data-order={f.order}>
            <code>{f.name}</code> — {dtypeName(f.dtype)}
          </li>
        ))}
      </ol>
      {features.toggle}
        </div>
      </details>
    </div>
  )
}
