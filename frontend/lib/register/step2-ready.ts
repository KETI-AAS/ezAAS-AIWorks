// 등록 2 단계 물음마다 「채워졌나」(다음으로 갈 수 있나). React 없음(카드 0225). 식은 C1 에서 register-workflow 에서 그대로 꺼내 시험으로 고정했고, C2 에서 칸 목록이 판정한다.
import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import type { Ready } from "@/lib/register/question-flow"
import { FIELDS, readyOf, type FieldDef, type FieldValues } from "@/lib/register/step2-fields"

export type BundleSteps = { zipFile: boolean; weightsFile: boolean; entryFile: boolean; refInputFile: boolean; refAnswerFile: boolean }

export type ReadyValues = {
  model: ModelForm
  dataset: DatasetForm
  /** M1: 모델 패키지면 올리기 방법을 골랐나, 다른 자산 유형이면 파일(또는 참조)이 찼나. */
  modelArtifactReady: boolean
  /** MZ ~ MO: 모델 패키지의 파일 물음마다의 판정(규칙은 bundle/materials 의 stepsOf). */
  bundle: BundleSteps
  /** D1: 학습 데이터셋 파일이 있고 비어 있지 않나. */
  datasetFileOk: boolean
  /** M2: 파이썬 버전을 알고 있나(AAS 가 주었거나 사람이 골랐다). */
  pythonVersionOk: boolean
  /** A2 ~ A4: 추론 칸 다섯의 물음별 판정(규칙은 question-flow 의 inferenceReady 한 곳). */
  inference: { A2: boolean; A3: boolean; A4: boolean }
}

/** 물음마다 채워졌나. 판정은 칸 목록(step2-fields)이 한다 — 여기는 화면이 계산한 값을 목록의 말로 옮길 뿐이다. */
export function step2Ready(v: ReadyValues, list: readonly FieldDef[] = FIELDS): Ready {
  return readyOf(fieldValuesOf(v), list)
}

/** 화면이 계산한 값을 칸 목록의 말(FieldValues)로 — 물음 판정(step2Ready)과 칸 판정(fieldStatesOf · 0250)이 같은 것을 쓴다. */
export function fieldValuesOf(v: ReadyValues): FieldValues {
  return {
    model: v.model,
    dataset: v.dataset,
    filled: { inferA2: v.inference.A2, inferA3: v.inference.A3, inferA4: v.inference.A4, modelArtifact: v.modelArtifactReady, ...v.bundle, datasetFile: v.datasetFileOk, pythonVersion: v.pythonVersionOk },
  }
}
