// 폼 처음 값과 「고른 모델 판의 계약이 정해 주는 칸」. 순수 모듈.
import type { TrainAlgorithmList } from "@/lib/deploy-engine/client"

import { metricsFor } from "./choices"
import { defaultParamTexts, paramFields } from "./params"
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
  gpus: "0",
  validationOn: false, // 기준값을 모르니 끄고 시작한다. 켜면 값을 적어야 한다
  metric: "accuracy",
  threshold: "",
}

// 계약이 잠기면 설정 칸은 계약 params 의 기본값 글자로, 지표는 그 문제 종류의 첫째(지금 값이 목록에 있으면 유지)로 채운다.
// 나눔 · 비율 · seed · GPU · 문턱 · 데이터셋은 앞 값을 둔다. 엔진이 지표 목록을 안 주면 문턱 적기는 꺼 둔다.
export function formFromContract(locked: LockedContract, list: TrainAlgorithmList, prev: TrainForm): TrainForm {
  const names = (metricsFor(list, locked.problemType) ?? []).map((m) => m.name)
  return {
    ...prev,
    params: defaultParamTexts(paramFields(locked.params)),
    metric: names.includes(prev.metric) ? prev.metric : (names[0] ?? ""),
    validationOn: prev.validationOn && list.metrics !== undefined,
  }
}
