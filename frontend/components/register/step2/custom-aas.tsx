"use client"

// AAS 묶음의 특별한 칸 둘(카드 0225): 「이 AAS 로 등록합니까」 확인 줄(A1)과 추론 칸 다섯(A2 ~ A4).
// 추론 칸은 AAS 가 밝힌 것이라 이 묶음에 있다(사람 결정 12-07). 칸 그리기는 InferenceFields 가 맡고, 목록에서 켜진 추론 칸만 한 덩이로 보인다.
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import { InferenceFields } from "@/components/register/inference-fields"
import { LabelsFromAnswer, type AnswerLabels } from "@/components/register/step2/labels-from-answer"
import { AasViewer } from "@/components/registry/aas-viewer"
import { Field, LockedBox } from "@/components/register/step2/field-parts"
import type { TreeNode } from "@/lib/aas/aas-types"
import type { InferenceGapField, InferencePrefill } from "@/lib/aas/ai-submodel"
import { modalityWord } from "@/lib/register/code-words"
import type { InferenceForm } from "@/lib/register/inference-fields"
import { NOTE_TEXT } from "@/lib/register/question-text"

/** A1 에 보이는 값(읽기만). */
export type AasSummary = {
  fileName: string
  fileSize: number
  tree?: TreeNode
  author: string
  modelVersion: string
  datasetVersion: string
  framework: string
}

export type InferenceView = {
  form: InferenceForm
  prefill: InferencePrefill
  gap: string | null
  gapField: InferenceGapField | null
  touched: ReadonlySet<InferenceGapField>
  onTouch: (field: InferenceGapField) => void
  classPrefill: string
  classNameHints: string[]
  /** 기준 답 파일의 타깃 열에서 뽑은 라벨(0231) */
  answer: AnswerLabels
  onChange: (next: InferenceForm) => void
}

function ReadonlyRow({ label, value, source, testId }: { label: string; value: string; source: string; testId?: string }) {
  const known = value && value !== NOTE_TEXT.asYetNothing && value !== NOTE_TEXT.notInHub && value !== NOTE_TEXT.notInAas
  return (
    <Field label={label} source={known ? source : undefined}>
      <div data-testid={testId}>
        <LockedBox value={value} />
      </div>
    </Field>
  )
}

export function AasConfirmView({ aas, prefill }: { aas: AasSummary; prefill: InferencePrefill }) {
  const modality = prefill.modality.value ? modalityWord(prefill.modality.value) : NOTE_TEXT.notInAas
  const outputs = prefill.outputNames.value.join(" · ") || NOTE_TEXT.notInAas
  return (
    <>
      <div className="grid gap-4 rounded-2xl bg-muted/30 p-4 md:grid-cols-2">
        <ReadonlyRow label="고른 AAS" value={aas.fileName} source={SOURCE_WORDS.hub} testId="a1-aas" />
        <ReadonlyRow label="작성자" value={aas.author} source={SOURCE_WORDS.hub} />
        <ReadonlyRow label="모델 버전 (Model version)" value={aas.modelVersion} source={SOURCE_WORDS.aas} />
        <ReadonlyRow label="학습 데이터셋 버전 (Dataset version)" value={aas.datasetVersion} source={SOURCE_WORDS.aas} />
        <ReadonlyRow label={FIELD_NAME.framework} value={aas.framework || "—"} source={SOURCE_WORDS.aas} />
        <ReadonlyRow label={FIELD_NAME.modality} value={modality} source={SOURCE_WORDS.aas} />
        <ReadonlyRow label={FIELD_NAME.outputNames} value={outputs} source={SOURCE_WORDS.aas} />
      </div>
      {aas.tree && (
        <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="aas-more-model">
          <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
            <span className="whitespace-nowrap">{NOTE_TEXT.aasTreeSummary}</span>{" "}
            <span className="text-xs font-normal text-muted-foreground">{NOTE_TEXT.aasTreeHelp}</span>
          </summary>
          <div className="mt-3">
            <AasViewer fileName={aas.fileName} fileSize={aas.fileSize} tree={aas.tree} />
          </div>
        </details>
      )}
    </>
  )
}

/** 이 물음에서 켜진 추론 칸(show)을 한 덩이로 그린다. */
export function InferenceBlock({ inference: v, show }: { inference: InferenceView; show: readonly InferenceGapField[] }) {
  return (
    <InferenceFields
      form={v.form}
      prefill={v.prefill}
      gap={v.gap}
      gapField={v.gapField}
      touched={v.touched}
      onTouch={v.onTouch}
      classPrefill={v.classPrefill}
      classNameHints={v.classNameHints}
      answerValues={v.answer.values}
      classExtra={<LabelsFromAnswer v={v} />}
      show={show}
      onChange={v.onChange}
    />
  )
}
