"use client"

import Link from "next/link"

import type { TrainContractState } from "@/hooks/use-train-contract"
import type { TrainContractView } from "@/lib/deploy-engine/client"
import { contractView } from "@/lib/training/train-contract"
import type { TrainBlock } from "@/lib/training/train-block"

import { Field, FieldSelect } from "./train-fields"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

// 서버가 넘긴 「올린 모델」 행에서 화면에 쓰는 칸만.
export type ModelChoice = { composition: number; versionId: number; name: string; versionLabel: string | null }
// rows 가 null 이면 등록 서비스에 닿지 못한 것이다.
export type ModelChoices = { rows: ModelChoice[] | null }

export function modelBlockReason(choices: ModelChoices): string | null {
  if (choices.rows === null) return "등록 서버에 연결하지 못했습니다."
  if (choices.rows.length === 0) return "등록한 모델이 없습니다. AI 자산 등록에서 먼저 등록하세요."
  return null
}

const label = (m: ModelChoice) => `${m.name} · ${m.versionLabel ?? "버전 이름 없음"} · 학습 조합 ${m.composition}`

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
      <Field label="모델 고르기" engine="aas_composition_id" errorKey="composition" error={error}>
        <FieldSelect
          testId="train-composition"
          value={value}
          disabled={reason !== null}
          onChange={onChange}
          choices={[
            { value: "", label: "고른다" },
            ...(choices.rows ?? []).map((m) => ({ value: String(m.composition), label: label(m) })),
          ]}
        />
      </Field>
      {reason && (
        <p className="text-sm text-destructive" data-testid="train-model-block">
          {reason}{" "}
          <Link href="/register" className="underline">
            AI 자산 등록으로 가기
          </Link>
        </p>
      )}
    </div>
  )
}

const MISSING = "정보 없음"

/** 학습할 수 없는 까닭과 엇갈린 항목. */
export function TrainBlockNotice({ block }: { block: TrainBlock }) {
  return (
    <div className="text-sm text-destructive" role="alert" data-testid="train-contract-reason-text">
      <p>{block.text}</p>
      {block.rows.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {block.rows.map((r) => (
            <li key={r.label}>
              {r.label}: {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ModelContract({ state, block }: { state: TrainContractState; block?: TrainBlock | null }) {
  return (
    <section className="rounded-lg border border-border p-3 text-sm" data-testid="train-model-contract">
      <h3 className="font-medium">고른 모델의 학습 정보</h3>
      {state.kind === "idle" && <p className="text-muted-foreground">모델을 고르면 학습에 필요한 정보를 불러옵니다.</p>}
      {state.kind === "loading" && <LoadingState label="학습 정보를 불러오는 중" rows={2} className="mt-2" />}
      {state.kind === "fail" && (
        <ErrorState
          testId="train-contract-error"
          className="mt-2"
          title="학습 정보를 불러오지 못했습니다"
          message={`${state.message}${state.code ? ` (${state.code})` : ""}`}
        />
      )}
      {state.kind === "ok" && <ContractBody view={state.view} block={block} />}
    </section>
  )
}

function ContractBody({ view, block }: { view: TrainContractView; block?: TrainBlock | null }) {
  const c = contractView(view)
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
      {block && <TrainBlockNotice block={block} />}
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
      <p>입력 열 {c.features.length}개</p>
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
