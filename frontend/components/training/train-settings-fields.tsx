"use client"

import type { TrainAlgorithm, TrainAlgorithmList } from "@/lib/de/client"
import { metricLabel, metricsFor, problemLabel, problemTypesOf, splitLabel, splitMethodsOf } from "@/lib/training/choices"
import { acceptingProblem, withAlgorithm, withProblemType } from "@/lib/training/form-defaults"
import { paramFields, type ParamField } from "@/lib/training/params"

import { CONTROL, Field, type FormProps } from "./train-fields"

type WithList = FormProps & { list: TrainAlgorithmList }
type WithAlgos = WithList & { replace: (f: FormProps["form"]) => void }

function Text({ id, value, onChange, type }: { id: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <input className={CONTROL} data-testid={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />
  )
}

export function ProblemAlgorithmFields({ form, errors, list, replace }: WithAlgos) {
  const { algorithms } = list
  const types = problemTypesOf(algorithms)
  const accepting = acceptingProblem(algorithms, form.problemType)
  return (
    <>
      <Field label="문제 종류" engine="problem_type" errorKey="problem_type" error={errors.problem_type}>
        <select
          className={CONTROL}
          data-testid="train-problem-type"
          value={form.problemType}
          onChange={(e) => replace(withProblemType(form, list, e.target.value))}
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {problemLabel(t)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="알고리즘" engine="algorithm" errorKey="algorithm" error={errors.algorithm}>
        <select
          className={CONTROL}
          data-testid="train-algorithm"
          value={form.algorithm}
          onChange={(e) => replace(withAlgorithm(form, algorithms.find((a) => a.algorithm === e.target.value)))}
        >
          {accepting.map((a) => (
            <option key={a.algorithm} value={a.algorithm}>
              {a.algorithm}
            </option>
          ))}
        </select>
      </Field>
    </>
  )
}

function rangeHint(f: ParamField): string {
  const range = f.min !== null || f.max !== null ? `범위 ${f.min ?? "…"} ~ ${f.max ?? "…"} · ` : ""
  return `${f.kind} · ${range}기본 ${f.defaultText}`
}

export function ParamFields({ form, set, errors, algorithm }: FormProps & { algorithm: TrainAlgorithm | undefined }) {
  if (!algorithm) return null
  const setParam = (name: string, v: string) => set({ params: { ...form.params, [name]: v } })
  return (
    <>
      {paramFields(algorithm.params).map((f) => (
        <Field
          key={f.name}
          label={f.name}
          engine={`hyperparameters.${f.name}`}
          errorKey={`param:${f.name}`}
          error={errors[`param:${f.name}`]}
          hint={rangeHint(f)}
        >
          {f.kind === "choice" ? (
            <select
              className={CONTROL}
              data-testid={`train-param-${f.name}`}
              value={form.params[f.name] ?? ""}
              onChange={(e) => setParam(f.name, e.target.value)}
            >
              {f.choices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={CONTROL}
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
      <Field label="정답 열" engine="target_name" errorKey="target" error={errors.target}>
        <Text id="train-target" value={form.target} onChange={(v) => set({ target: v })} />
      </Field>
      <Field label="나눔 방식" engine="split.method" errorKey="split_method">
        <select
          className={CONTROL}
          data-testid="train-split-method"
          value={form.splitMethod}
          onChange={(e) => set({ splitMethod: e.target.value })}
        >
          {(methods ?? ["random"]).map((m) => (
            <option key={m} value={m}>
              {splitLabel(m)}
            </option>
          ))}
        </select>
        {methods === null && (
          <p className="text-xs text-muted-foreground" data-testid="train-split-methods-missing">
            엔진이 나눔 방식 목록을 주지 않아 엔진 기본값(무작위)만 보낸다.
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
        <Field label="seed" engine="split.random_seed" errorKey="seed" error={errors.seed} hint="비우면 엔진이 정한다(null).">
          <Text id="train-seed" value={form.seed} onChange={(v) => set({ seed: v })} />
        </Field>
        <Field label="GPU 수" engine="requested_gpus" errorKey="gpus" error={errors.gpus}>
          <Text id="train-gpus" value={form.gpus} onChange={(v) => set({ gpus: v })} />
        </Field>
      </div>
    </>
  )
}

export function ValidationFields({ form, set, errors, list }: WithList) {
  const metrics = metricsFor(list, form.problemType)
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          data-testid="train-validation-on"
          disabled={metrics === null}
          checked={metrics !== null && form.validationOn}
          onChange={(e) => set({ validationOn: e.target.checked })}
        />
        문턱 적기 <code className="text-xs font-normal text-muted-foreground">validation</code>
      </label>
      {metrics === null && (
        <p className="text-xs text-muted-foreground" data-testid="train-metrics-missing">
          엔진이 지표 목록을 주지 않아 문턱을 적을 수 없다.
        </p>
      )}
      {metrics !== null && form.validationOn && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="지표" engine="validation.metric" errorKey="metric" error={errors.metric}>
            <select
              className={CONTROL}
              data-testid="train-metric"
              value={form.metric}
              onChange={(e) => set({ metric: e.target.value })}
            >
              {metrics.map((m) => (
                <option key={m.name} value={m.name}>
                  {metricLabel(m)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="문턱" engine="validation.threshold" errorKey="threshold" error={errors.threshold}>
            <Text id="train-threshold" value={form.threshold} onChange={(v) => set({ threshold: v })} />
          </Field>
        </div>
      )}
    </div>
  )
}
