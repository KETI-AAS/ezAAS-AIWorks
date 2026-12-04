"use client"

import type { TrainAlgorithmList } from "@/lib/de/client"
import { splitMethodsOf } from "@/lib/training/choices"
import { countParam } from "@/lib/training/intensity"
import { paramName, splitMethodName } from "@/lib/training/korean-names"
import { paramFields, type ParamField } from "@/lib/training/params"
import type { LockedContract } from "@/lib/training/train-contract"

import { RUN_INPUT, RunField, type RunFormProps } from "./run-field"

// 엔진 나눔 방식 이름(코드 값). 화면에는 splitMethodName 의 한글만 나간다.
const TIME_BASED = "time_based"
const DEFAULT_METHODS = ["random"]

function rangeHint(f: ParamField, hint: string): string {
  const range = f.min !== null || f.max !== null ? ` 범위 ${f.min ?? "…"} ~ ${f.max ?? "…"} ·` : ""
  return `${hint}${range} 처음 ${f.defaultText}`
}

function ParamInput({ f, algorithm, props }: { f: ParamField; algorithm: string; props: RunFormProps }) {
  const { form, set, errors, disabled } = props
  const { label, hint } = paramName(algorithm, f.name)
  const id = `train-param-${f.name}`
  const change = (v: string) => set({ params: { ...form.params, [f.name]: v } })
  const isChoice = f.kind === "choice"
  return (
    <RunField label={label} hint={rangeHint(f, hint)} errorKey={`param:${f.name}`} error={errors[`param:${f.name}`]}>
      {isChoice ? (
        <select className={RUN_INPUT} data-testid={id} aria-label={label} disabled={disabled} value={form.params[f.name] ?? ""} onChange={(e) => change(e.target.value)}>
          {f.choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <input className={RUN_INPUT} data-testid={id} aria-label={label} type="number" min={f.min ?? undefined} max={f.max ?? undefined} step={f.kind === "int" ? 1 : "any"} disabled={disabled} value={form.params[f.name] ?? ""} onChange={(e) => change(e.target.value)} />
      )}
    </RunField>
  )
}

function SplitOptions({ props, list }: { props: RunFormProps; list: TrainAlgorithmList }) {
  const { form, set, errors, disabled } = props
  const methods = splitMethodsOf(list)
  const options = methods ?? DEFAULT_METHODS
  const showTime = (methods?.includes(TIME_BASED) ?? false) && form.splitMethod === TIME_BASED
  return (
    <>
      <RunField label="나눔 방식" errorKey="split_method" error={errors.split_method} hint="무작위로 섞을지, 시간 순으로 자를지입니다. 시간에 따라 바뀌는 데이터면 시간 순을 고르세요.">
        <select className={RUN_INPUT} data-testid="train-split-method" aria-label="나눔 방식" disabled={disabled} value={form.splitMethod} onChange={(e) => set({ splitMethod: e.target.value })}>
          {options.map((m) => (
            <option key={m} value={m}>
              {splitMethodName(m)}
            </option>
          ))}
        </select>
        {methods === null && (
          <p className="text-xs text-muted-foreground" data-testid="train-split-methods-missing">
            나누는 방식 목록을 불러오지 못해 기본값(무작위)으로 진행합니다.
          </p>
        )}
      </RunField>
      {showTime && (
        <RunField label="시간 열" errorKey="time_column" error={errors.time_column} hint="시간 순일 때 기준이 되는 열 이름입니다. 시간 순이면 꼭 적습니다.">
          <input className={RUN_INPUT} data-testid="train-time-column" aria-label="시간 열" disabled={disabled} value={form.timeColumn} onChange={(e) => set({ timeColumn: e.target.value })} />
        </RunField>
      )}
    </>
  )
}

// 세부 설정(처음 닫힘): 매개변수(횟수 칸은 ① 에만 있어 뺀다) · 나눔 방식 · 씨앗값 · 그래픽 카드.
export function RunAdvanced({ form, set, errors, disabled, locked, list }: RunFormProps & { locked: LockedContract; list: TrainAlgorithmList }) {
  const props = { form, set, errors, disabled }
  const count = countParam(locked.algorithm)
  const fields = paramFields(locked.params).filter((f) => f.name !== count)
  return (
    <details className="border-t border-border px-5 py-4" data-testid="train-advanced">
      <summary className="cursor-pointer text-sm font-medium">세부 설정 — 매개변수 · 나눔 방식 · 씨앗값 · 그래픽 카드</summary>
      <div className="mt-4 flex flex-col gap-4">
        {fields.map((f) => (
          <ParamInput key={f.name} f={f} algorithm={locked.algorithm} props={props} />
        ))}
        <SplitOptions props={props} list={list} />
        <RunField label="씨앗값" errorKey="seed" error={errors.seed} hint="같은 숫자면 같은 줄로 나뉩니다. 앞 학습과 비교하려면 바꾸지 마세요.">
          <input className={RUN_INPUT} data-testid="train-seed" aria-label="씨앗값" disabled={disabled} value={form.seed} onChange={(e) => set({ seed: e.target.value })} />
        </RunField>
        <RunField label="그래픽 카드 수" errorKey="gpus" error={errors.gpus} hint="지금 엔진은 그래픽 카드를 쓰지 않아 0 으로 둡니다.">
          <input className={RUN_INPUT} data-testid="train-gpus" aria-label="그래픽 카드 수" disabled={disabled} value={form.gpus} onChange={(e) => set({ gpus: e.target.value })} />
        </RunField>
      </div>
    </details>
  )
}
