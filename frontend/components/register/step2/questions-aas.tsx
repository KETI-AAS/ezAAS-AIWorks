"use client"

// AAS 묶음 물음 넷: 이 AAS 로 등록합니까(A1) · 입력 종류(A2) · 맞히는 열 · 출력 이름(A3) · 문제 종류 · 분류 값(A4).
// 추론 칸 다섯은 AAS 가 밝힌 것이라 이 묶음에 있다(사람 결정 12-07). 칸 그리기는 InferenceFields 가 맡고 여기서는 물음마다 고른 칸만 보인다.
import { InferenceFields } from "@/components/register/inference-fields"
import { AasViewer } from "@/components/registry/aas-viewer"
import { Field, LockedBox } from "@/components/register/step2/field-parts"
import { QuestionShell, type QuestionNav } from "@/components/register/step2/question-shell"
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
  onChange: (next: InferenceForm) => void
}

function ReadonlyRow({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <Field label={label}>
      <div data-testid={testId}>
        <LockedBox value={value} />
      </div>
    </Field>
  )
}

function AasConfirm({ aas, prefill, nav }: { aas: AasSummary; prefill: InferencePrefill; nav: QuestionNav }) {
  const modality = prefill.modality.value ? modalityWord(prefill.modality.value) : "AAS 에 적히지 않음"
  const outputs = prefill.outputNames.value.join(" · ") || "AAS 에 적히지 않음"
  return (
    <QuestionShell id="A1" nav={nav}>
      <div className="grid gap-4 rounded-2xl bg-muted/30 p-4 md:grid-cols-2">
        <ReadonlyRow label="고른 AAS" value={aas.fileName} testId="a1-aas" />
        <ReadonlyRow label="작성자" value={aas.author} />
        <ReadonlyRow label="모델 판" value={aas.modelVersion} />
        <ReadonlyRow label="AAS 에 적힌 학습 데이터 판" value={aas.datasetVersion} />
        <ReadonlyRow label="도구" value={aas.framework || "—"} />
        <ReadonlyRow label="AAS 가 밝힌 입력" value={modality} />
        <ReadonlyRow label="AAS 가 밝힌 출력" value={outputs} />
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
    </QuestionShell>
  )
}

const SHOW: Record<"A2" | "A3" | "A4", readonly InferenceGapField[]> = {
  A2: ["modality"],
  A3: ["outputTarget", "outputNames"],
  A4: ["problem", "classValues"],
}

export function AasQuestion({ id, aas, inference, nav }: { id: "A1" | "A2" | "A3" | "A4"; aas: AasSummary; inference: InferenceView; nav: QuestionNav }) {
  if (id === "A1") return <AasConfirm aas={aas} prefill={inference.prefill} nav={nav} />
  const v = inference
  return (
    <QuestionShell id={id} nav={nav}>
      <InferenceFields
        form={v.form}
        prefill={v.prefill}
        gap={v.gap}
        gapField={v.gapField}
        touched={v.touched}
        onTouch={v.onTouch}
        classPrefill={v.classPrefill}
        classNameHints={v.classNameHints}
        show={SHOW[id]}
        onChange={v.onChange}
      />
    </QuestionShell>
  )
}
