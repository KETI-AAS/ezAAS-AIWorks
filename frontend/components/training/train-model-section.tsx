"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { getInputContract, type InputContractView } from "@/lib/de/client"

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
          <Link href="/register" className="underline">
            올리기 화면
          </Link>
        </p>
      )}
      <ModelContract versionId={choices.rows?.find((m) => String(m.composition) === value)?.versionId ?? null} />
    </div>
  )
}

type ContractState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "fail"; message: string }
  | { kind: "ok"; data: InputContractView }

function ModelContract({ versionId }: { versionId: number | null }) {
  const [state, setState] = useState<ContractState>({ kind: "idle" })
  useEffect(() => {
    if (versionId === null) {
      setState({ kind: "idle" })
      return
    }
    let alive = true
    setState({ kind: "loading" })
    getInputContract(versionId).then((r) => {
      if (!alive) return
      // 엔진에 묻지 못한 것과 엔진이 「기록 없음」이라 답한 것을 섞지 않는다.
      if (r.kind !== "ok") {
        setState({ kind: "fail", message: r.message })
        return
      }
      const usable = r.data.prepared && (r.data.features?.length ?? 0) > 0
      setState(usable ? { kind: "ok", data: r.data } : { kind: "none" })
    })
    return () => {
      alive = false
    }
  }, [versionId])

  return (
    <section className="rounded-lg border border-border p-3 text-sm" data-testid="train-model-contract">
      <h3 className="font-medium">고른 모델의 계약</h3>
      {state.kind === "idle" && <p className="text-muted-foreground">모델을 고르면 엔진의 기록을 읽는다.</p>}
      {state.kind === "loading" && <p className="text-muted-foreground">엔진에 묻는 중</p>}
      {state.kind === "none" && <p className="text-muted-foreground">엔진 기록 없음</p>}
      {state.kind === "fail" && <p className="text-destructive">엔진에 묻지 못했다. {state.message}</p>}
      {state.kind === "ok" && <ContractBody data={state.data} />}
    </section>
  )
}

function ContractBody({ data }: { data: InputContractView }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        참고 — 엔진은 아직 학습 계약을 따로 주지 않는다. 지금은 올린 판의 서빙 명세다.
      </p>
      <p>문제 유형: {data.problem_type ?? "엔진이 적지 않음"}</p>
      <ul className="list-disc pl-5">
        {(data.features ?? []).map((f) => (
          <li key={f.name}>
            <code>{f.name}</code> — {f.dtype}
          </li>
        ))}
      </ul>
    </div>
  )
}
