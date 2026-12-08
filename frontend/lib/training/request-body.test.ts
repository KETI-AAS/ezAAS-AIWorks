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
    { ...FORM, ratioTest: "0.3", splitMethod: "time_based", timeColumn: " ", metric: "rmse", threshold: "abc" },
    LOCKED,
    METRICS,
  )
  expect(r.ok).toBe(false)
  if (r.ok) return
  const by = Object.fromEntries(r.errors.map((e) => [e.field, e.message]))
  expect(Object.keys(by).sort()).toEqual(["metric", "ratio_sum", "threshold", "time_column"])
  expect(by.ratio_sum).toContain("합은 1")
  expect(by.time_column).toContain("시간 열")
  expect(by.metric).toContain("평가 지표")
  expect(by.threshold).toContain("합격 임계값")
  // 엔진이 지표 목록을 안 주면 문턱 켬은 막힌다.
  const unknown = buildTrainRunBody(FORM, LOCKED, null)
  expect(unknown.ok).toBe(false)
  if (!unknown.ok) expect(unknown.errors).toEqual([{ field: "metric", message: "평가 지표 목록을 불러오지 못해 합격 임계값을 적을 수 없습니다." }])
})

it("그래픽 카드 수는 본문에 싣지 않고, 난수 시드 오류 글은 화면 이름으로 시작한다", () => {
  const r = buildTrainRunBody(FORM, LOCKED, METRICS)
  expect(r.ok && Object.keys(r.body)).not.toContain("requested_gpus")
  const bad = buildTrainRunBody({ ...FORM, seed: "1.5" }, LOCKED, METRICS)
  expect(bad.ok === false && bad.errors).toEqual([{ field: "seed", message: "난수 시드 (Random seed)는 정수로 적거나 비우세요." }])
})

it("계약이 없거나 학습할 수 없는 판이면 본문이 없다", () => {
  const r = buildTrainRunBody(FORM, null, METRICS)
  expect(r).toEqual({
    ok: false,
    errors: [{ field: "contract", message: "고른 모델 버전의 학습 스키마를 불러오지 못했거나 학습할 수 없는 버전입니다." }],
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

it("문턱 글자가 비면 판정하지 않고(validation null) 지표 · 목록이 없어도 막지 않는다", () => {
  for (const threshold of ["", "  "]) {
    const r = buildTrainRunBody({ ...FORM, threshold }, LOCKED, METRICS)
    expect(r.ok && r.body.validation).toBeNull()
  }
  // 문턱이 비면 지표를 못 불러와도 숫자만 내는 학습은 시작할 수 있다.
  expect(buildTrainRunBody({ ...FORM, threshold: "" }, LOCKED, null).ok).toBe(true)
  // 글자가 있으면 지금 규칙 그대로 — 글자가 숫자가 아니거나 지표 목록 밖이면 막는다.
  const bad = buildTrainRunBody({ ...FORM, threshold: "0.4", metric: "rmse" }, LOCKED, METRICS)
  expect(bad.ok === false && bad.errors.map((e) => e.field)).toEqual(["metric"])
})

it("설정 칸 오류 글은 화면 이름(한국어 + 괄호 안 영어)으로 시작하고 괄호 없는 엔진 칸 이름을 내지 않는다", () => {
  const r = buildTrainRunBody({ ...FORM, params: { iterations: "0", learning_rate: "0.2" } }, LOCKED, METRICS)
  expect(r.ok).toBe(false)
  if (r.ok) return
  const e = r.errors.find((x) => x.field === "param:iterations")
  expect(e?.message.startsWith("반복 횟수 (Iterations): ")).toBe(true)
  expect(e?.message).not.toContain("iterations")
})

it("모델 AAS 에서 온 칸은 기본값과 같아도 싣고 출처 aas, 하나라도 고치면 user, AAS 칸이 없으면 출처를 안 보낸다", () => {
  const from = "AIModelNameplate / AITypeSpecificInformation / Hyperparameter / Hyperparameter"
  const origins = { iterations: { source: "aas" as const, aasText: "500", from }, learning_rate: { source: "aas" as const, aasText: "0.2", from } }
  const asIs = buildTrainRunBody({ ...FORM, params: { iterations: "500", learning_rate: "0.2" }, paramOrigins: origins }, LOCKED, METRICS)
  expect(asIs.ok && asIs.body.hyperparameters).toEqual({ iterations: 500, learning_rate: 0.2 })
  expect(asIs.ok && asIs.body.hyperparameters_source).toBe("aas")
  const edited = buildTrainRunBody({ ...FORM, params: { iterations: "800", learning_rate: "0.2" }, paramOrigins: origins }, LOCKED, METRICS)
  expect(edited.ok && edited.body.hyperparameters).toEqual({ iterations: 800, learning_rate: 0.2 })
  expect(edited.ok && edited.body.hyperparameters_source).toBe("user")
  const plain = buildTrainRunBody({ ...FORM, params: { iterations: "500", learning_rate: "0.1" } }, LOCKED, METRICS)
  expect(plain.ok && "hyperparameters_source" in plain.body).toBe(false)
  // AAS 에서 온 칸이 없으면 예전 본문 그대로(엔진이 user 로 적는다)
  const typed = buildTrainRunBody({ ...FORM, params: { iterations: "700", learning_rate: "0.1" } }, LOCKED, METRICS)
  expect(typed.ok && typed.body.hyperparameters).toEqual({ iterations: 700 })
  expect(typed.ok && "hyperparameters_source" in typed.body).toBe(false)
})
