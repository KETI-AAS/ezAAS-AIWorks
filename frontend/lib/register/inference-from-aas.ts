// 추론에 필요한 칸(입력 종류 · 맞히는 열 · 출력 이름 · 문제 종류)을 AAS 에서 채운다. React · fetch 없음.
// feat/v1front-polish 757707f lib/api/capability-discovery.ts 의 함수 셋을 옮긴 것이다.
import { exactSubmodelKind, inferenceFieldsGap, inferencePrefill } from "@/lib/aas/ai-submodel"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { inputsOf, type AasInputs } from "@/lib/aas/inputs"
import { formFromPrefill, parseOutputNames, toInferenceBody, type InferenceFieldsBody } from "@/lib/register/inference-fields"

export function inferenceFromAas(
  env: AasEnvironment,
  /** AAS 가 못 준 칸을 PCB 기본값 · 데이터셋 파일에서 메운 값(lib/register/pcb-defaults). 없으면 AAS 값만. */
  fill?: { problem: string; classValues: string[] },
  /** 사람이 고른 문제 유형. 있으면 AAS 값 · 기본값보다 앞선다. */
  chosenProblem = "",
): { ok: true; body: InferenceFieldsBody } | { ok: false; reason: string } {
  const prefill = aasPrefill(env)
  const form = formFromPrefill(prefill)
  if (chosenProblem) form.problem = chosenProblem
  if (fill && !form.problem) form.problem = fill.problem
  if (fill && form.problem === "classification") form.classValues = fill.classValues.join(";")
  const gap = inferenceFieldsGap({
    modality: form.modality,
    outputTarget: form.outputTarget,
    outputNames: prefill.outputNames.value,
    problem: form.problem,
    classValues: parseOutputNames(form.classValues),
  })
  if (gap || (!fill && form.problem === "classification")) {
    return { ok: false, reason: gap ?? "분류 모델은 분류 값이 필요한데 AAS 에 없습니다 — 지금 등록 화면은 AAS 값만 씁니다." }
  }
  return { ok: true, body: toInferenceBody(form, prefill) }
}

export function aasPrefill(env: AasEnvironment) {
  const submodels = env.submodels ?? []
  const datasetSm = submodels.find((s) => exactSubmodelKind(s) === "dataset")
  const modelSm = submodels.find((s) => exactSubmodelKind(s) === "model")
  return inferencePrefill(modelSm, datasetSm)
}

/** AAS 가 말한 문제 종류(classification · regression). 정하지 못하면 빈 글. */
export const aasProblem = (env: AasEnvironment) => formFromPrefill(aasPrefill(env)).problem

/** AAS 의 맞히는 열(데이터셋 파일 머리에서 찾을 열). 없으면 빈 글. */
export const aasTarget = (env: AasEnvironment) => aasPrefill(env).outputTarget.value

/** 이름판 Inputs/DimensionN 에 적힌 입력 정의(이름 · 의미 · 단위 · 범위). 이름판이 없으면 빈 목록. */
export function aasInputs(env: AasEnvironment): AasInputs {
  return inputsOf(env, (env.submodels ?? []).find((s) => exactSubmodelKind(s) === "model"))
}
