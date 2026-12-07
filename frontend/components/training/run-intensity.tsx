"use client"

import { Check, Target, Zap } from "lucide-react"
import type { ReactNode } from "react"

import { applyIntensity, countLabel, countParam, countUnit, type Intensity } from "@/lib/training/intensity"
import { paramFields, type ParamField } from "@/lib/training/params"
import type { LockedContract } from "@/lib/training/train-contract"
import { cn } from "@/lib/utils"

import { RUN_INPUT, RunField, SectionHead, type RunFormProps } from "./run-field"
import { RunParams } from "./run-params"

type Props = RunFormProps & {
  locked: LockedContract
  mode: Intensity
  onMode: (m: Intensity) => void
}

function Tile({ on, disabled, onClick, icon, title, children }: { on: boolean; disabled: boolean; onClick: () => void; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-xl border p-4 text-left transition-colors",
        on ? "border-primary bg-primary/5 shadow-sm" : "border-border bg-background hover:bg-muted/30",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
            on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background",
          )}
        >
          {on ? <Check className="size-3" /> : null}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon}
            <p className="font-semibold">{title}</p>
          </div>
          {children}
        </div>
      </div>
    </button>
  )
}

// 정밀일 때만 보이는 횟수 칸. 세부 설정의 매개변수에는 이 칸이 없다.
function PreciseCount({ props, field, name, label, unit }: { props: RunFormProps; field: ParamField; name: string; label: string; unit: string }) {
  const { form, set, errors, disabled } = props
  const range = field.min !== null && field.max !== null ? `${field.min} ~ ${field.max} · ` : ""
  return (
    <div className="mt-4 rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
      <RunField label={label} hint={`${range}엔진 기본 ${field.defaultText} ${unit} · 정수로 적습니다.`} error={errors[`param:${name}`]} errorKey={`param:${name}`}>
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
      </RunField>
    </div>
  )
}

// 하이퍼파라미터 차례: 기본값(모든 설정이 엔진 기본) · 직접 설정(횟수를 적고, 나머지는 접힘 안에서).
export function RunIntensity({ form, set, errors, disabled, locked, mode, onMode }: Props) {
  const fields = paramFields(locked.params)
  const name = countParam(locked.algorithm)
  const field = fields.find((f) => f.name === name)
  const label = countLabel(locked.algorithm)
  const unit = countUnit(locked.algorithm)
  const precise = mode === "precise"

  const pick = (m: Intensity) => {
    if (disabled) return
    onMode(m)
    if (m === "quick") set({ params: applyIntensity(form, "quick", fields).params })
  }

  return (
    <div className="px-5 py-5" data-testid="train-intensity">
      <SectionHead num="2" title="하이퍼파라미터 (Hyperparameters)" hint={`${label} 를 엔진 기본값으로 둘지 직접 적을지 고릅니다. 많을수록 오래 걸리고 더 자세히 배웁니다.`} />
      <p className="-mt-2 mb-3 pl-8 text-xs leading-5 text-muted-foreground" data-testid="train-no-epoch">트리 모델에는 에포크 (Epoch)가 없습니다. 반복 횟수나 트리 개수가 그 자리입니다.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile on={mode === "quick"} disabled={disabled} onClick={() => pick("quick")} icon={<Zap className="size-4 text-emerald-500" />} title="기본값 (Default)">
          <p className="mt-2 font-mono text-sm font-semibold" data-testid="train-quick-count">
            {label} {field?.defaultText ?? "?"} {unit}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">엔진 기본값 그대로 학습합니다. 처음에는 이것을 고르세요.</p>
        </Tile>
        <Tile on={precise} disabled={disabled} onClick={() => pick("precise")} icon={<Target className="size-4 text-violet-500" />} title="직접 설정 (Custom)">
          <p className="mt-2 text-xs leading-5 text-muted-foreground">{label} 를 직접 적습니다. 너무 크면 학습 데이터에만 맞습니다 — 과적합 (Overfitting).</p>
        </Tile>
      </div>
      {precise && field && <PreciseCount props={{ form, set, errors, disabled }} field={field} name={name} label={label} unit={unit} />}
      {precise && <RunParams fields={fields.filter((f) => f.name !== name)} algorithm={locked.algorithm} props={{ form, set, errors, disabled }} />}
    </div>
  )
}
