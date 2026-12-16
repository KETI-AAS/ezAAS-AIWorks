// 「검토 및 등록」 의 「보낼 값」 표. React 없음.
// 값을 따로 계산하지 않는다 — request.registerValues 가 낸 값(머리글이 되는 바로 그 값)을 사람 말 줄로 늘어놓기만 한다.
import { modalityWord, problemWord } from "@/lib/register/code-words"
import { FIELD_NAME, NO_BASE_MODEL } from "@/lib/register/field-names"
import type { RegisterValues } from "@/lib/register/request"

export type ReviewRow = { label: string; value: string; span?: boolean }
export type ReviewGroups = { model: ReviewRow[]; dataset: ReviewRow[]; visibility: string }

const row = (label: string, value: string, span?: boolean): ReviewRow[] => (value.trim() ? [{ label, value, ...(span ? { span } : {}) }] : [])

/** `datasetFileName` 은 함께 올릴 데이터셋 파일. 없으면 null. */
export function reviewGroups({ header: h, datasetCard: card }: RegisterValues, datasetFileName: string | null): ReviewGroups {
  const f = h.inferenceFields
  return {
    model: [
      ...row(FIELD_NAME.zipFile, h.fileName, true),
      ...row(FIELD_NAME.title, h.modelName, true),
      ...row(FIELD_NAME.task, h.taskType),
      ...row(FIELD_NAME.summary, h.modelSummary, true),
      ...row(FIELD_NAME.keywords, h.modelKeywords.join(", "), true),
      ...row(FIELD_NAME.modality, modalityWord(f.modality.value)),
      ...row(FIELD_NAME.target, f.output_target.value),
      ...row(FIELD_NAME.outputNames, f.output_dimensions.value.join(", ")),
      ...row(FIELD_NAME.problem, problemWord(f.problem.value)),
      ...row(FIELD_NAME.classValues, f.class_values.value.join(", "), true),
      ...row(FIELD_NAME.python, h.pythonVersion),
      ...row(FIELD_NAME.baseModel, h.baseModel === NO_BASE_MODEL ? "없음 — 처음부터" : h.baseModel),
    ],
    dataset: [
      ...row(FIELD_NAME.datasetFile, datasetFileName ?? "", true),
      ...row(FIELD_NAME.datasetName, h.datasetTitle, true),
      ...row(FIELD_NAME.detailType, h.datasetDetailType),
      ...row(FIELD_NAME.summary, card.summary, true),
      ...row(FIELD_NAME.keywords, card.keywords.join(", "), true),
    ],
    visibility: h.visibility,
  }
}
