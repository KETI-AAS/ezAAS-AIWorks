// 폼 처음 값과 「고른 모델 판의 계약이 정해 주는 칸」. 순수 모듈.
import type { TrainAlgorithmList } from "@/lib/de/client"

import type { AasHyperparameters } from "./aas-hyperparameters"
import { metricsFor } from "./choices"
import { prefillParams } from "./param-origin"
import { paramFields } from "./params"
import type { TrainForm } from "./request-body"
import type { LockedContract } from "./train-contract"

export const EMPTY_FORM: TrainForm = {
  composition: "",
  dataset: "",
  params: {},
  splitMethod: "random",
  timeColumn: "",
  ratioTrain: "0.7",
  ratioValid: "0.1",
  ratioTest: "0.2",
  seed: "42",
  validationOn: true,
  metric: "accuracy",
  threshold: "",
  paramOrigins: {},
  paramNotes: [],
}

// 계약이 잠기면 설정 칸은 모델 AAS 학습 설정 값(그 칸 이름이 있으면) 또는 계약 params 의 기본값 글자로,
// 지표는 그 문제 종류의 첫째(지금 값이 목록에 있으면 유지)로 채운다. aas 가 null 이면 모두 엔진 기본값이다.
// 나눔 · 비율 · seed · 문턱 · 데이터셋은 앞 값을 둔다. 엔진이 지표 목록을 안 주면 문턱 적기는 꺼 둔다.
export function formFromContract(locked: LockedContract, list: TrainAlgorithmList, prev: TrainForm, aas: AasHyperparameters | null = null): TrainForm {
  const names = (metricsFor(list, locked.problemType) ?? []).map((m) => m.name)
  const pre = prefillParams(paramFields(locked.params), aas)
  return {
    ...prev,
    params: pre.texts,
    paramOrigins: pre.origins,
    paramNotes: pre.notes,
    metric: names.includes(prev.metric) ? prev.metric : (names[0] ?? ""),
    validationOn: list.metrics !== undefined,
  }
}
