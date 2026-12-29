"use client"

import Link from "next/link"

import { ChoiceSelect } from "@/components/choice-select"
import type { TrainContractState } from "@/hooks/use-train-contract"
import type { TrainContractView } from "@/lib/deploy-engine/client"
import { problemLabel } from "@/lib/training/choices"
import { contractView } from "@/lib/training/train-contract"

import { Field } from "./train-fields"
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
        <ChoiceSelect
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

/** 고른 모델에서 정해진 학습 정보. 고치는 칸이 아니라 읽는 정보라, 입력 칸 모양을 쓰지 않는다(사람 12-29). */
export function ModelContract({ state }: { state: TrainContractState }) {
  const trainable = state.kind === "ok" ? state.view.trainable : null
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-muted/40 p-5" data-testid="train-model-contract">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-semibold">고른 모델의 학습 정보</h3>
        {trainable !== null && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${trainable ? "bg-success/15 text-success" : "bg-destructive/10 text-destructive"}`}
            data-testid="train-contract-trainable"
            data-trainable={String(trainable)}
          >
            {trainable ? "학습할 수 있습니다" : "학습할 수 없습니다"}
          </span>
        )}
      </div>
      {state.kind === "idle" && <p className="text-sm text-muted-foreground">모델을 고르면 학습에 필요한 정보를 불러옵니다.</p>}
      {state.kind === "loading" && <LoadingState label="학습 정보를 불러오는 중" rows={2} />}
      {state.kind === "fail" && (
        <ErrorState
          testId="train-contract-error"
          title="학습 정보를 불러오지 못했습니다"
          message={`${state.message}${state.code ? ` (${state.code})` : ""}`}
        />
      )}
      {state.kind === "ok" && <ContractBody view={state.view} />}
    </section>
  )
}

function Fact({ label, id, value }: { label: string; id: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-[15px] font-semibold" data-testid={id}>
        {value}
      </dd>
    </div>
  )
}

function ContractBody({ view }: { view: TrainContractView }) {
  const c = contractView(view)
  return (
    <>
      {c.simulated && (
        <p className="text-xs text-muted-foreground" data-testid="train-contract-simulated">
          예시 결과(실제 모델 값 아님)
        </p>
      )}
      {c.reason !== null && (
        <p className="text-sm text-destructive">
          <span data-testid="train-contract-reason-text">{c.reasonText}</span>{" "}
          <code className="text-xs text-muted-foreground" data-testid="train-contract-reason">
            ({c.reason})
          </code>
        </p>
      )}
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
        <Fact label="문제 종류" id="train-contract-problem-type" value={c.problemType === null ? MISSING : problemLabel(c.problemType)} />
        <Fact label="알고리즘" id="train-contract-algorithm" value={c.algorithm ?? MISSING} />
        <Fact label="정답 열" id="train-contract-target" value={c.target ?? MISSING} />
        {c.labels !== null && <Fact label="분류 값" id="train-contract-labels" value={c.labels.join(" · ")} />}
      </dl>
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">입력 열 {c.features.length}개</p>
        <ul className="flex flex-wrap gap-2">
          {c.features.map((f) => (
            <li
              key={f.order}
              className="inline-flex items-baseline gap-1.5 rounded-full bg-card px-3 py-1 text-sm ring-1 ring-border"
              data-testid="train-contract-feature"
              data-order={f.order}
            >
              <span className="font-medium">{f.name}</span>
              <span className="text-xs text-muted-foreground">{f.dtype}</span>
            </li>
          ))}
        </ul>
      </div>
      {c.trainable && <p className="text-xs text-muted-foreground">고른 모델 버전에서 정해진 값이라 여기서 바꿀 수 없습니다.</p>}
    </>
  )
}
