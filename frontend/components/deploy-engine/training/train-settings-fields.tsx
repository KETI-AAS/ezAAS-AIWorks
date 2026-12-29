"use client"

import { ChoiceSelect } from "@/components/choice-select"
import { Input } from "@/components/ui/input"
import type { TrainAlgorithmList, TrainParam } from "@/lib/deploy-engine/client"
import { splitLabel, splitMethodsOf } from "@/lib/training/choices"
import { paramFields, type ParamField } from "@/lib/training/params"
import { paramLabel } from "@/lib/works/train/settings"

import { Field, type FormProps } from "./train-fields"

type WithList = FormProps & { list: TrainAlgorithmList }

function Text({ id, value, onChange, type }: { id: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <Input data-testid={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />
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

// 화면에 두지 않는 설정(사람 12-29). 폼에는 엔진 기본값이 그대로 들어 있어 학습은 기본값으로 돈다.
// 그 기본값이 검사에 걸리면 까닭을 볼 수 있게 그때만 칸을 보인다.
const HIDDEN_PARAMS = new Set(["learning_rate", "l2_leaf_reg"])

// params 는 고른 모델 판의 학습 계약이 준 일반 기본값 · 범위다.
export function ParamFields({ form, set, errors, params }: FormProps & { params: TrainParam[] }) {
  const setParam = (name: string, v: string) => set({ params: { ...form.params, [name]: v } })
  return (
    <>
      {paramFields(params).filter((f) => !HIDDEN_PARAMS.has(f.name) || errors[`param:${f.name}`]).map((f) => (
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

// 난수 고정값 · GPU 수 · 통과 기준은 화면에 두지 않는다(사람 12-29). 폼 처음 값(EMPTY_FORM: 42 · 0 · 끔)이 그대로 간다.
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
    </>
  )
}
