// 폼 글자 → POST /train-runs 본문. 화면이 막는 것은 꼴뿐이고, 범위 규칙(bad_threshold)과
// 검증 조각 규칙(valid_split_required)은 엔진 거절 문구를 그대로 보인다. 순수 모듈.
import type { TrainAlgorithm, TrainMetric, TrainRunBody } from "@/lib/de/client"

import { paramFields, parseParam, toNumber } from "./params"

export type TrainForm = {
  composition: string
  dataset: string
  problemType: string
  algorithm: string
  params: Record<string, string>
  target: string
  splitMethod: string
  timeColumn: string
  ratioTrain: string
  ratioValid: string
  ratioTest: string
  seed: string
  gpus: string
  validationOn: boolean
  metric: string
  threshold: string
}

export type FieldError = { field: string; message: string }
export type BuildResult = { ok: true; body: TrainRunBody } | { ok: false; errors: FieldError[] }

function intOf(text: string): number | null {
  const n = toNumber(text)
  return n !== null && Number.isInteger(n) ? n : null
}

function checkIds(form: TrainForm, errors: FieldError[]) {
  const comp = intOf(form.composition)
  if (comp === null || comp < 1) errors.push({ field: "composition", message: "aas_composition_id: 모델(짝)을 고른다." })
  const ds = intOf(form.dataset)
  if (ds === null || ds < 1) errors.push({ field: "dataset", message: "ai_ready_dataset_id: 1 이상의 정수를 적거나 고른다." })
}

function checkRatios(form: TrainForm, errors: FieldError[]): [number, number, number] {
  const tr = toNumber(form.ratioTrain)
  const va = toNumber(form.ratioValid)
  const te = toNumber(form.ratioTest)
  if (tr === null || tr <= 0 || tr >= 1) errors.push({ field: "ratio_train", message: "split.train_ratio: 0 보다 크고 1 보다 작은 숫자를 적는다." })
  if (va === null || va < 0 || va >= 1) errors.push({ field: "ratio_valid", message: "split.valid_ratio: 0 이상 1 미만의 숫자를 적는다." })
  if (te === null || te <= 0 || te >= 1) errors.push({ field: "ratio_test", message: "split.test_ratio: 0 보다 크고 1 보다 작은 숫자를 적는다." })
  if (tr !== null && va !== null && te !== null && Math.round((tr + va + te) * 1000) / 1000 !== 1) {
    errors.push({ field: "ratio_sum", message: "split: 학습 + 검증 + 시험 비율의 합이 1 이어야 한다." })
  }
  return [tr ?? 0, va ?? 0, te ?? 0]
}

// metrics 는 엔진이 준 이 문제 종류의 지표 목록. 엔진이 안 줬으면 null.
function checkValidation(form: TrainForm, metrics: TrainMetric[] | null, errors: FieldError[]): TrainRunBody["validation"] {
  if (!form.validationOn) return null
  if (metrics === null) {
    errors.push({ field: "metric", message: "validation.metric: 엔진이 지표 목록을 주지 않아 문턱을 적을 수 없다." })
  } else if (!metrics.some((m) => m.name === form.metric)) {
    errors.push({ field: "metric", message: "validation.metric: 이 문제 종류의 지표를 고른다." })
  }
  const th = toNumber(form.threshold)
  if (th === null) errors.push({ field: "threshold", message: "validation.threshold: 문턱을 숫자로 적는다." })
  return { metric: form.metric, threshold: th ?? 0 }
}

function checkAlgorithm(form: TrainForm, algorithm: TrainAlgorithm | undefined, errors: FieldError[]): Record<string, number | string> {
  const out: Record<string, number | string> = {}
  if (!algorithm) {
    errors.push({ field: "algorithm", message: "algorithm: 알고리즘을 고른다." })
    return out
  }
  if (!algorithm.problem_types.includes(form.problemType)) {
    errors.push({ field: "algorithm", message: "algorithm: 고른 문제 종류를 받지 않는 알고리즘이다." })
  }
  for (const f of paramFields(algorithm.params)) {
    const r = parseParam(f, form.params[f.name] ?? "")
    if (r.ok) out[f.name] = r.value
    else errors.push({ field: `param:${f.name}`, message: `hyperparameters.${r.message}` })
  }
  return out
}

function checkSplitExtras(form: TrainForm, errors: FieldError[]): number | null {
  if (form.splitMethod === "time_based" && form.timeColumn.trim() === "") {
    errors.push({ field: "time_column", message: "split.time_column: 시간 순 나눔에는 시간 열이 필요하다." })
  }
  const seedText = form.seed.trim()
  const seed = seedText === "" ? null : intOf(seedText)
  if (seedText !== "" && seed === null) errors.push({ field: "seed", message: "split.random_seed: 정수를 적거나 비운다." })
  return seed
}

export function buildTrainRunBody(form: TrainForm, algorithm: TrainAlgorithm | undefined, metrics: TrainMetric[] | null): BuildResult {
  const errors: FieldError[] = []
  checkIds(form, errors)
  const hyperparameters = checkAlgorithm(form, algorithm, errors)
  if (form.target.trim() === "") errors.push({ field: "target", message: "target_name: 정답 열 이름을 적는다." })
  const [tr, va, te] = checkRatios(form, errors)
  const seed = checkSplitExtras(form, errors)
  const gpus = intOf(form.gpus)
  if (gpus === null || gpus < 0) errors.push({ field: "gpus", message: "requested_gpus: 0 이상의 정수를 적는다." })
  const validation = checkValidation(form, metrics, errors)
  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    body: {
      aas_composition_id: intOf(form.composition) as number,
      ai_ready_dataset_id: intOf(form.dataset) as number,
      algorithm: form.algorithm,
      hyperparameters,
      target_name: form.target.trim(),
      problem_type: form.problemType,
      split: {
        method: form.splitMethod,
        ...(form.splitMethod === "time_based" ? { time_column: form.timeColumn.trim() } : {}),
        train_ratio: tr,
        valid_ratio: va,
        test_ratio: te,
        random_seed: seed,
      },
      requested_gpus: gpus as number,
      validation,
    },
  }
}
