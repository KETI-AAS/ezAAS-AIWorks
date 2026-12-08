"use client"

import { countLabel, countParam, countUnit } from "@/lib/training/intensity"
import { prefillError } from "@/lib/training/param-origin"
import { paramFields, type ParamField } from "@/lib/training/params"
import type { LockedContract } from "@/lib/training/train-contract"

import { RUN_INPUT, RunField, SectionHead, type RunFormProps } from "./run-field"
import { ParamSource } from "./run-param-source"
import { RunParams } from "./run-params"

type Props = RunFormProps & { locked: LockedContract }

// 늘 보이는 횟수 칸(반복 횟수 · 트리 개수). 처음 값은 모델 AAS 학습 설정 값 또는 엔진 기본값이다(formFromContract).
function CountField({ props, field, name, label, unit }: { props: RunFormProps; field: ParamField; name: string; label: string; unit: string }) {
  const { form, set, errors, disabled } = props
  const range = field.min !== null && field.max !== null ? `범위 ${field.min} ~ ${field.max} ${unit} · ` : ""
  return (
    <RunField label={label} hint={`${range}많을수록 오래 걸리고 과적합 (Overfitting) 위험`} error={errors[`param:${name}`]} errorKey={`param:${name}`}>
      <input
        className={RUN_INPUT}
        data-testid={`train-param-${name}`}
        aria-label={label}
        type="number"
        min={field.min ?? undefined}
        max={field.max ?? undefined}
        step={1}
        disabled={disabled}
        value={form.params[name] ?? ""}
        onChange={(e) => set({ params: { ...form.params, [name]: e.target.value } })}
      />
      <ParamSource field={field} props={props} />
    </RunField>
  )
}

// 모델 AAS 에서 온 값이 엔진 범위 밖이면 열자마자 그 칸 오류로 보인다(시작을 누르면 같은 칸이 막는다). 시작 때의 오류가 먼저다.
function withPrefillErrors(fields: ParamField[], form: RunFormProps["form"], errors: Record<string, string>, algorithm: string): Record<string, string> {
  const out = { ...errors }
  for (const f of fields) {
    const key = `param:${f.name}`
    const e = prefillError(f, form.paramOrigins?.[f.name], form.params[f.name] ?? "", algorithm)
    if (e !== null && out[key] === undefined) out[key] = e
  }
  return out
}

// 하이퍼파라미터 차례: 횟수 숫자 칸 하나 + 나머지는 「세부 설정」 접힘 안에서.
export function RunIntensity({ form, set, errors, disabled, locked }: Props) {
  const fields = paramFields(locked.params)
  const name = countParam(locked.algorithm)
  const field = fields.find((f) => f.name === name)
  const label = countLabel(locked.algorithm)
  const shown = withPrefillErrors(fields, form, errors, locked.algorithm)
  const props = { form, set, errors: shown, disabled }

  return (
    <div className="px-5 py-5" data-testid="train-intensity">
      <SectionHead num="2" title="하이퍼파라미터 (Hyperparameters)" hint="처음 값은 이 모델 AAS 의 학습 설정 값이고, 거기 없는 칸은 엔진 기본값입니다. 바꾸지 않아도 학습할 수 있습니다." />
      <p className="-mt-2 mb-3 pl-8 text-xs leading-5 text-muted-foreground" data-testid="train-no-epoch">트리 모델에는 에포크 (Epoch)가 없습니다. 반복 횟수나 트리 개수가 그 자리입니다.</p>
      {(form.paramNotes ?? []).map((n) => (
        <p key={n} className="-mt-1 mb-3 pl-8 text-xs leading-5 text-muted-foreground" data-testid="train-param-note">
          {n}
        </p>
      ))}
      {field && <CountField props={props} field={field} name={name} label={label} unit={countUnit(locked.algorithm)} />}
      <RunParams fields={fields.filter((f) => f.name !== name)} algorithm={locked.algorithm} props={props} />
    </div>
  )
}
