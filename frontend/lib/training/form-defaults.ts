// 폼 처음 값과 「문제 종류 · 알고리즘을 바꾸면 따라 바뀌는 칸」. 순수 모듈.
import type { TrainAlgorithm, TrainAlgorithmList } from "@/lib/de/client"

import { metricsFor, problemTypesOf } from "./choices"
import { defaultParamTexts, paramFields } from "./params"
import type { TrainForm } from "./request-body"

export const EMPTY_FORM: TrainForm = {
  composition: "",
  dataset: "",
  problemType: "binary_classification",
  algorithm: "",
  params: {},
  target: "",
  splitMethod: "random",
  timeColumn: "",
  ratioTrain: "0.7",
  ratioValid: "0.1",
  ratioTest: "0.2",
  seed: "42",
  gpus: "0",
  validationOn: true,
  metric: "accuracy",
  threshold: "",
}

export const acceptingProblem = (algorithms: TrainAlgorithm[], problemType: string) =>
  algorithms.filter((a) => a.problem_types.includes(problemType))

// 알고리즘을 고르면 그 알고리즘 기본값으로 설정 칸을 다시 채운다.
export function withAlgorithm(form: TrainForm, algorithm: TrainAlgorithm | undefined): TrainForm {
  return {
    ...form,
    algorithm: algorithm?.algorithm ?? "",
    params: algorithm ? defaultParamTexts(paramFields(algorithm.params)) : {},
  }
}

// 문제 종류를 바꾸면 알고리즘(그 종류를 받는 첫째)과 지표(그 종류의 첫째)를 맞춘다. 문턱 글자는 그대로 둔다.
export function withProblemType(form: TrainForm, list: TrainAlgorithmList, problemType: string): TrainForm {
  const { algorithms } = list
  const names = (metricsFor(list, problemType) ?? []).map((m) => m.name)
  const next: TrainForm = { ...form, problemType, metric: names.includes(form.metric) ? form.metric : (names[0] ?? "") }
  const current = algorithms.find((a) => a.algorithm === form.algorithm)
  if (current?.problem_types.includes(problemType)) return next
  return withAlgorithm(next, acceptingProblem(algorithms, problemType)[0])
}

// 엔진 알고리즘 목록이 도착했을 때의 처음 폼. 기본은 이진 분류.
// 엔진이 지표 목록을 안 주면 문턱 적기는 꺼 둔다.
export function formFromAlgorithms(list: TrainAlgorithmList): TrainForm {
  const types = problemTypesOf(list.algorithms)
  const pt = types.includes("binary_classification") ? "binary_classification" : (types[0] ?? "binary_classification")
  const start: TrainForm = { ...EMPTY_FORM, algorithm: "", validationOn: list.metrics !== undefined }
  return withProblemType(start, list, pt)
}
