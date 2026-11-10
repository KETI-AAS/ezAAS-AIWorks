import { expect, it } from "vitest"

import type { TrainMetric } from "@/lib/de/client"

import { buildTrainRunBody, type TrainForm } from "./request-body"
import type { LockedContract } from "./train-contract"

// 폼 글자 → 본문 변환만 본다. 못 보는 것: 엔진의 범위 검사와 실제 접수(끝 시험이 본다).
const LOCKED: LockedContract = {
  versionId: 17,
  algorithm: "catboost",
  problemType: "binary_classification",
  target: "label",
  params: [
    { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
    { name: "learning_rate", type: "float", default: 0.1, minimum: 0, maximum: 1 },
  ],
}
const METRICS: TrainMetric[] = [
  { name: "accuracy", higher_is_better: true },
  { name: "f1", higher_is_better: true },
  { name: "roc_auc", higher_is_better: true },
]
const FORM: TrainForm = {
  composition: "7",
  dataset: "3",
  params: { iterations: "100", learning_rate: "0.2" },
  splitMethod: "random",
  timeColumn: "ts",
  ratioTrain: "0.7",
  ratioValid: "0.1",
  ratioTest: "0.2",
  seed: "42",
  gpus: "0",
  validationOn: true,
  metric: "f1",
  threshold: "0.4",
}

it("칸이 엔진 본문 이름 · 형 그대로 본문이 되고, 문턱 끔이면 null · 시간 열은 시간 순일 때만 싣는다", () => {
  const r = buildTrainRunBody(FORM, LOCKED, METRICS)
  expect(r).toEqual({
    ok: true,
    body: {
      aas_composition_id: 7,
      ai_model_version_id: 17,
      ai_ready_dataset_id: 3,
      algorithm: "catboost",
      hyperparameters: { iterations: 100, learning_rate: 0.2 },
      target_name: "label",
      problem_type: "binary_classification",
      split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
      requested_gpus: 0,
      validation: { metric: "f1", threshold: 0.4 },
    },
  })
  const off = buildTrainRunBody({ ...FORM, validationOn: false, seed: "", splitMethod: "time_based" }, LOCKED, METRICS)
  expect(off.ok && off.body.validation).toBeNull()
  expect(off.ok && off.body.split).toEqual({
    method: "time_based",
    time_column: "ts",
    train_ratio: 0.7,
    valid_ratio: 0.1,
    test_ratio: 0.2,
    random_seed: null,
  })
})

it("막는 꼴마다 칸 이름이 붙은 문구를 낸다", () => {
  const r = buildTrainRunBody(
    { ...FORM, ratioTest: "0.3", splitMethod: "time_based", timeColumn: " ", metric: "rmse", threshold: "" },
    LOCKED,
    METRICS,
  )
  expect(r.ok).toBe(false)
  if (r.ok) return
  const by = Object.fromEntries(r.errors.map((e) => [e.field, e.message]))
  expect(Object.keys(by).sort()).toEqual(["metric", "ratio_sum", "threshold", "time_column"])
  expect(by.ratio_sum).toContain("합이 1")
  expect(by.time_column).toContain("split.time_column")
  expect(by.metric).toContain("validation.metric")
  expect(by.threshold).toContain("validation.threshold")
  // 엔진이 지표 목록을 안 주면 문턱 켬은 막힌다.
  const unknown = buildTrainRunBody(FORM, LOCKED, null)
  expect(unknown.ok).toBe(false)
  if (!unknown.ok) expect(unknown.errors).toEqual([{ field: "metric", message: "validation.metric: 엔진이 지표 목록을 주지 않아 문턱을 적을 수 없다." }])
})

it("계약이 없거나 학습할 수 없는 판이면 본문이 없다", () => {
  const r = buildTrainRunBody(FORM, null, METRICS)
  expect(r).toEqual({
    ok: false,
    errors: [{ field: "contract", message: "ai_model_version_id: 고른 모델 판의 학습 계약을 읽지 못했거나 학습할 수 없는 판이다." }],
  })
  expect("body" in r).toBe(false)
})

it("학습할 수 있는 판이면 본문 셋은 계약 값이고 판 번호가 실리며 기본값과 다른 설정만 싣는다", () => {
  // 폼(TrainForm)에는 알고리즘 · 문제 종류 · 정답 열 글자가 들어갈 칸이 없다 — 세 값은 locked 에서만 온다.
  const r = buildTrainRunBody({ ...FORM, params: { iterations: "100", learning_rate: "0.1" } }, LOCKED, METRICS)
  expect(r.ok && r.body).toMatchObject({
    ai_model_version_id: 17,
    algorithm: "catboost",
    problem_type: "binary_classification",
    target_name: "label",
    hyperparameters: { iterations: 100 },
  })
  expect(r.ok && Object.keys(r.body.hyperparameters)).toEqual(["iterations"])
  const untouched = buildTrainRunBody({ ...FORM, params: { iterations: "500", learning_rate: "0.1" } }, LOCKED, METRICS)
  expect(untouched.ok && untouched.body.hyperparameters).toEqual({})
})
