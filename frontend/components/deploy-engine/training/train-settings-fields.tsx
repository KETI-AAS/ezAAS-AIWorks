"use client"

import { useId } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { ChoiceSelect } from "@/components/choice-select"
import { Input } from "@/components/ui/input"
import type { TrainAlgorithmList, TrainParam } from "@/lib/deploy-engine/client"
import { metricLabel, metricsFor, problemLabel, splitLabel, splitMethodsOf } from "@/lib/training/choices"
import { paramFields, type ParamField } from "@/lib/training/params"
import type { LockedContract } from "@/lib/training/train-contract"
import { paramLabel } from "@/lib/works/train/settings"

import { Field, type FormProps } from "./train-fields"

type WithList = FormProps & { list: TrainAlgorithmList }

function Text({ id, value, onChange, type }: { id: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <Input data-testid={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />
  )
}

const LOCK_HINT = "고른 모델 버전에서 정해진 값입니다 — 바꿀 수 없습니다."

function LockedText({ id, value }: { id: string; value: string }) {
  return (
    <p className="h-8 w-full rounded-lg border border-input bg-muted/40 px-2.5 py-1 text-sm" data-testid={id}>
      {value}
    </p>
  )
}

// 알고리즘 · 문제 종류 · 정답 열은 고른 모델 판의 학습 계약이 정한다. 고치는 칸이 없다.
export function LockedFields({ locked, errors }: { locked: LockedContract; errors: FormProps["errors"] }) {
  return (
    <>
      <Field label="문제 종류" engine="problem_type" errorKey="problem_type" error={errors.problem_type} hint={LOCK_HINT}>
        <LockedText id="train-problem-type" value={problemLabel(locked.problemType)} />
      </Field>
      <Field label="알고리즘" engine="algorithm" errorKey="algorithm" error={errors.algorithm} hint={LOCK_HINT}>
        <LockedText id="train-algorithm" value={locked.algorithm} />
      </Field>
      <Field label="정답 열" engine="target_name" errorKey="target" error={errors.target} hint={LOCK_HINT}>
        <LockedText id="train-target" value={locked.target} />
      </Field>
    </>
  )
}

function rangeHint(f: ParamField): string {
  const range = f.min !== null || f.max !== null ? `범위 ${f.min ?? "…"} ~ ${f.max ?? "…"} · ` : ""
  return `${range}기본 ${f.defaultText}`
}

// 한국어 이름과 함께 원래 이름을 괄호로. 모르는 설정은 원래 이름 그대로. iterations 는 CatBoost 만 쓴다.
const settingLabel = (name: string) => {
  const label = paramLabel(name === "iterations" ? "catboost" : "", name).replace(/ \(.*\)$/, "")
  return label === name ? name : `${label} (${name})`
}

// params 는 고른 모델 판의 학습 계약이 준 일반 기본값 · 범위다.
export function ParamFields({ form, set, errors, params }: FormProps & { params: TrainParam[] }) {
  const setParam = (name: string, v: string) => set({ params: { ...form.params, [name]: v } })
  return (
    <>
      {paramFields(params).map((f) => (
        <Field
          key={f.name}
          label={settingLabel(f.name)}
          engine={`hyperparameters.${f.name}`}
          errorKey={`param:${f.name}`}
          error={errors[`param:${f.name}`]}
          hint={rangeHint(f)}
        >
          {f.kind === "choice" ? (
            <ChoiceSelect
              testId={`train-param-${f.name}`}
              value={form.params[f.name] ?? ""}
              onChange={(v) => setParam(f.name, v)}
              choices={f.choices.map((c) => ({ value: c, label: c }))}
            />
          ) : (
            <Input
              data-testid={`train-param-${f.name}`}
              type="number"
              min={f.min ?? undefined}
              max={f.max ?? undefined}
              step={f.kind === "int" ? 1 : "any"}
              value={form.params[f.name] ?? ""}
              onChange={(e) => setParam(f.name, e.target.value)}
            />
          )}
        </Field>
      ))}
    </>
  )
}

export function SplitFields({ form, set, errors, list }: WithList) {
  const methods = splitMethodsOf(list)
  return (
    <>
      <Field label="나눔 방식" engine="split.method" errorKey="split_method">
        <ChoiceSelect
          testId="train-split-method"
          value={form.splitMethod}
          onChange={(v) => set({ splitMethod: v })}
          choices={(methods ?? ["random"]).map((m) => ({ value: m, label: splitLabel(m) }))}
        />
        {methods === null && (
          <p className="text-xs text-muted-foreground" data-testid="train-split-methods-missing">
            나누는 방식 목록을 불러오지 못해 기본값(무작위)으로 진행합니다.
          </p>
        )}
      </Field>
      {methods?.includes("time_based") && form.splitMethod === "time_based" && (
        <Field label="시간 열" engine="split.time_column" errorKey="time_column" error={errors.time_column}>
          <Text id="train-time-column" value={form.timeColumn} onChange={(v) => set({ timeColumn: v })} />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="학습 비율" engine="split.train_ratio" errorKey="ratio_train" error={errors.ratio_train}>
          <Text id="train-ratio-train" value={form.ratioTrain} onChange={(v) => set({ ratioTrain: v })} />
        </Field>
        <Field label="검증 비율" engine="split.valid_ratio" errorKey="ratio_valid" error={errors.ratio_valid}>
          <Text id="train-ratio-valid" value={form.ratioValid} onChange={(v) => set({ ratioValid: v })} />
        </Field>
        <Field label="시험 비율" engine="split.test_ratio" errorKey="ratio_test" error={errors.ratio_test}>
          <Text id="train-ratio-test" value={form.ratioTest} onChange={(v) => set({ ratioTest: v })} />
        </Field>
      </div>
      {errors.ratio_sum && (
        <p className="text-xs text-destructive" data-testid="train-error-ratio_sum">
          {errors.ratio_sum}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="난수 고정값" engine="split.random_seed" errorKey="seed" error={errors.seed} hint="같은 값을 넣으면 같은 방식으로 나뉩니다. 비우면 AI 엔진이 정합니다.">
          <Text id="train-seed" value={form.seed} onChange={(v) => set({ seed: v })} />
        </Field>
        <Field label="GPU 수" engine="requested_gpus" errorKey="gpus" error={errors.gpus}>
          <Text id="train-gpus" value={form.gpus} onChange={(v) => set({ gpus: v })} />
        </Field>
      </div>
    </>
  )
}

export function ValidationFields({ form, set, errors, list, problemType }: WithList & { problemType: string }) {
  const metrics = metricsFor(list, problemType)
  const toggle = useId()
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <label className="flex items-center gap-2 text-sm font-medium" htmlFor={toggle}>
        <Checkbox
          id={toggle}
          data-testid="train-validation-on"
          disabled={metrics === null}
          checked={metrics !== null && form.validationOn}
          onCheckedChange={(on) => set({ validationOn: on === true })}
        />
        통과 기준 정하기
      </label>
      {metrics === null && (
        <p className="text-xs text-muted-foreground" data-testid="train-metrics-missing">
          지표 목록을 불러오지 못해 통과 기준을 정할 수 없습니다.
        </p>
      )}
      {metrics !== null && form.validationOn && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="지표" engine="validation.metric" errorKey="metric" error={errors.metric}>
            <ChoiceSelect
              testId="train-metric"
              value={form.metric}
              onChange={(v) => set({ metric: v })}
              choices={metrics.map((m) => ({ value: m.name, label: metricLabel(m) }))}
            />
          </Field>
          <Field label="통과 기준" engine="validation.threshold" errorKey="threshold" error={errors.threshold}>
            <Text id="train-threshold" value={form.threshold} onChange={(v) => set({ threshold: v })} />
          </Field>
        </div>
      )}
    </div>
  )
}
