"use client"

import { paramName } from "@/lib/training/korean-names"
import type { ParamField } from "@/lib/training/params"

import { RUN_INPUT, RunField, type RunFormProps } from "./run-field"
import { ParamSource } from "./run-param-source"

// 「세부 설정」: 나머지 하이퍼파라미터(처음 닫힘). 반복 횟수 · 트리 개수 칸은 위에 늘 보여 여기 없다.
// 처음 값과 그 출처는 칸 아래 출처 줄이 말한다(모델 AAS 학습 설정 · 엔진 기본값 · 직접 고침).
function rangeHint(f: ParamField, hint: string): string {
  const range = f.min !== null || f.max !== null ? ` 범위 ${f.min ?? "…"} ~ ${f.max ?? "…"}` : ""
  return `${hint}${range}`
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
      <ParamSource field={f} props={props} />
    </RunField>
  )
}

export function RunParams({ fields, algorithm, props }: { fields: ParamField[]; algorithm: string; props: RunFormProps }) {
  if (fields.length === 0) return null
  // 오류가 접힘 안에 숨지 않게, 걸리면 펼친다.
  const failed = fields.some((f) => props.errors[`param:${f.name}`])
  return (
    <details className="mt-3" data-testid="train-advanced" open={failed ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium">세부 설정 · 다른 하이퍼파라미터 {fields.length}개</summary>
      <div className="mt-4 flex flex-col gap-4">
        {fields.map((f) => (
          <ParamInput key={f.name} f={f} algorithm={algorithm} props={props} />
        ))}
      </div>
    </details>
  )
}
