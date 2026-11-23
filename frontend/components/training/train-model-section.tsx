"use client"

import Link from "next/link"

import type { TrainContractState } from "@/hooks/use-train-contract"
import type { TrainContractView } from "@/lib/de/client"
import { contractView } from "@/lib/training/train-contract"

import { CONTROL, Field } from "./train-fields"

// 서버가 넘긴 「올린 모델」 행에서 화면에 쓰는 칸만.
export type ModelChoice = { composition: number; versionId: number; name: string; versionLabel: string | null }
// rows 가 null 이면 등록 서비스에 닿지 못한 것이다.
export type ModelChoices = { rows: ModelChoice[] | null }

export function modelBlockReason(choices: ModelChoices): string | null {
  if (choices.rows === null) return "등록 서비스에 닿지 못했다."
  if (choices.rows.length === 0) return "올린 모델이 없다. 올리기 화면에서 먼저 올린다."
  return null
}

const label = (m: ModelChoice) => `${m.name} · ${m.versionLabel ?? "판 이름 없음"} · 짝 ${m.composition}`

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
          <Link href="/register/aasx" className="underline">
            올리기 화면
          </Link>
        </p>
      )}
    </div>
  )
}

const MISSING = "엔진이 적지 않음"

export function ModelContract({ state }: { state: TrainContractState }) {
  return (
    <section className="rounded-lg border border-border p-3 text-sm" data-testid="train-model-contract">
      <h3 className="font-medium">고른 모델의 계약</h3>
      {state.kind === "idle" && <p className="text-muted-foreground">모델을 고르면 엔진의 학습 계약을 읽는다.</p>}
      {state.kind === "loading" && <p className="text-muted-foreground">엔진에 묻는 중</p>}
      {state.kind === "fail" && (
        <p className="text-destructive" data-testid="train-contract-error">
          학습 계약을 읽지 못했다. {state.message}
          {state.code && <> ({state.code})</>}
        </p>
      )}
      {state.kind === "ok" && <ContractBody view={state.view} />}
    </section>
  )
}

function ContractBody({ view }: { view: TrainContractView }) {
  const c = contractView(view)
  return (
    <div className="flex flex-col gap-1">
      {c.simulated && (
        <p className="text-xs text-muted-foreground" data-testid="train-contract-simulated">
          시뮬레이션 · 대역 (출처 {view.provenance ?? "unknown"})
        </p>
      )}
      <p data-testid="train-contract-trainable" data-trainable={String(c.trainable)}>
        {c.trainable ? "학습할 수 있다" : "학습할 수 없다"}
      </p>
      {c.reason !== null && (
        <p>
          까닭 <code data-testid="train-contract-reason">{c.reason}</code> —{" "}
          <span data-testid="train-contract-reason-text">{c.reasonText}</span>
        </p>
      )}
      <p>
        알고리즘: <span data-testid="train-contract-algorithm">{c.algorithm ?? MISSING}</span>
      </p>
      <p>
        문제 종류: <span data-testid="train-contract-problem-type">{c.problemType ?? MISSING}</span>
      </p>
      <p>
        정답 열: <span data-testid="train-contract-target">{c.target ?? MISSING}</span>
      </p>
      <p>
        라벨: <span data-testid="train-contract-labels">{c.labels === null ? MISSING : c.labels.join(" · ")}</span>
      </p>
      <p>특징 열 {c.features.length}개(엔진 순서)</p>
      <ol className="list-decimal pl-5">
        {c.features.map((f) => (
          <li key={f.order} data-testid="train-contract-feature" data-order={f.order}>
            <code>{f.name}</code> — {f.dtype}
          </li>
        ))}
      </ol>
    </div>
  )
}
