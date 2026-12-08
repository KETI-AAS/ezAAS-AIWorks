"use client"

// 라벨 칸 아래(카드 0231): 라벨 물음이 기준 답 물음보다 앞이라, AAS 에 라벨이 없으면 여기서 같은 파일을 고를 수 있다.
// 기준 답에 나온 값과 칸의 글이 다르면 둘 다 보인다.
import type { InferenceView } from "@/components/register/step2/custom-aas"
import { AssetFileField, SourceLine } from "@/components/register/step2/field-parts"
import { FIELD_NAME } from "@/lib/register/field-names"
import { parseOutputNames } from "@/lib/register/inference-fields"
import { NOTE_TEXT } from "@/lib/register/question-text"

export type AnswerLabels = {
  values: string
  reason: string | null
  checking: boolean
  file: File | null
  setFile: (file: File | null) => void
  submitting: boolean
}

export function LabelsFromAnswer({ v }: { v: InferenceView }) {
  const { answer, form, classPrefill } = v
  if (form.problem !== "classification") return null
  const picker = !classPrefill && form.modality === "tabular"
  const found = parseOutputNames(answer.values)
  const differs = !!answer.values && answer.values !== form.classValues
  return (
    <>
      {picker && (
        <div className="mt-1 flex flex-col gap-1.5" data-testid="labels-from-answer">
          <p className="text-xs text-muted-foreground">{NOTE_TEXT.labelsFromAnswerHelp}</p>
          <p className="text-xs font-medium">{FIELD_NAME.refAnswer}</p>
          <AssetFileField testId="asset-file-labels" fieldKey="labelsAnswer" accept=".csv,.json" file={answer.file} onChange={answer.setFile} problem={answer.reason} checking={answer.checking} disabled={answer.submitting} />
        </div>
      )}
      {picker && !!answer.values && !differs && <SourceLine text={NOTE_TEXT.labelsFilled} testId="labels-filled" />}
      {differs && <SourceLine text={`${NOTE_TEXT.labelsInAnswer}: ${found.slice(0, 10).join(" · ")}`} testId="labels-in-answer" />}
    </>
  )
}
