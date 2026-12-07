// 등록 2 단계 물음마다 「채워졌나」(다음으로 갈 수 있나). React 없음(카드 0225). register-workflow 안의 식을 그대로 꺼냈다(C1).
import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import type { Ready } from "@/lib/register/question-flow"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"

export type ReadyValues = {
  model: ModelForm
  dataset: DatasetForm
  /** M1: 모델 파일(또는 참조) 칸이 찼나 — 화면이 고른 자산 유형 · 파일에서 계산해 넘긴다. */
  modelArtifactReady: boolean
  /** D1: 학습 데이터셋 파일이 있고 비어 있지 않나. */
  datasetFileOk: boolean
  /** A2 ~ A4: 추론 칸 다섯의 물음별 판정(규칙은 question-flow 의 inferenceReady 한 곳). */
  inference: { A2: boolean; A3: boolean; A4: boolean }
}

export function step2Ready(v: ReadyValues): Ready {
  const { model, dataset } = v
  return {
    A1: true,
    A2: v.inference.A2,
    A3: v.inference.A3,
    A4: v.inference.A4,
    M1: v.modelArtifactReady,
    M2: true, // 선택 물음 — 비어 있어도 된다(넘기기 · 다음)
    M3: Boolean(model.title.trim() && model.task),
    M4: Boolean(model.license && model.summary.trim() && model.keywords.trim() && !summaryGap(model.summary) && !keywordsGap(model.keywords)),
    D1: v.datasetFileOk, // 학습 데이터셋 파일은 필수(사람 결정 12-07)
    D2: Boolean(dataset.detailType),
    D3: true, // 0222 가 켠다(지금은 question-flow 에서 꺼져 있다)
    D4: Boolean(dataset.title.trim() && dataset.task && dataset.visibility && dataset.summary.trim() && dataset.keywords.trim() && !summaryGap(dataset.summary) && !keywordsGap(dataset.keywords)),
  }
}
