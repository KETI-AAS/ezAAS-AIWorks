"use client"

// 한 물음의 칸들을 칸 목록(lib/register/step2-fields.ts)에서 꺼내 순서대로 그린다(카드 0225). 물음이 어떤 칸을 가졌는지는 이 파일에 없다.
// 글 · 고르기 · 긴 글 · 키워드 칸은 field-view, 모양이 특별한 칸(custom)은 custom-*.tsx 의 그림을 아래 표에서 고른다 — 새 custom 이 생기면 표에 한 줄을 안 더하면 tsc 가 막는다.
import { Fragment, type ReactNode } from "react"

import { AasConfirmView, InferenceBlock, type AasSummary, type InferenceView } from "@/components/register/step2/custom-aas"
import { BundleZipView, EntryView, ReferenceAnswerView, ReferenceInputView, RequirementsView, WeightsView } from "@/components/register/step2/custom-bundle"
import { DatasetCategoryView, DatasetFileReadView, DatasetFileView, type DatasetView } from "@/components/register/step2/custom-dataset"
import { AssetTypeView, BaseModelView, ModelFileView, PythonVersionView, type ModelView } from "@/components/register/step2/custom-model"
import { FieldView } from "@/components/register/step2/field-view"
import { QuestionShell, type QuestionNav } from "@/components/register/step2/question-shell"
import type { InferenceGapField } from "@/lib/aas/ai-submodel"
import type { CustomKind, FieldDef, FieldId, StdField } from "@/lib/register/step2-fields"
import { fieldsOf, valueOf } from "@/lib/register/step2-fields"
import type { QuestionId } from "@/lib/register/question-flow"
import type { Prefill } from "@/lib/register/prefill"
import type { QuestionText } from "@/lib/register/question-text"

/** prefill: 이미 가진 값으로 미리 채운 글 칸(lib/register/prefill) — 출처 줄이 쓴다. */
export type QuestionViews = { aas: AasSummary; inference: InferenceView; model: ModelView; dataset: DatasetView; prefill?: Prefill }

/** 칸 이름표 중 InferenceFields 가 아는 추론 칸 이름과 같은 것(custom: "inference" 인 칸의 id). */
const asInferenceField = (id: FieldId) => id as InferenceGapField

// inference 는 같은 물음의 추론 칸을 한 덩이로 그려서 이 표에 없다.
const CUSTOM_VIEWS: Record<Exclude<CustomKind, "inference">, (v: QuestionViews) => ReactNode> = {
  aasConfirm: (v) => <AasConfirmView aas={v.aas} prefill={v.inference.prefill} />,
  modelFile: (v) => <ModelFileView m={v.model} />,
  // 아래 여섯은 모델 패키지의 칸이다 — 그 물음은 올리기 방법을 골랐을 때만 목록에 있다(question-flow activeFor)
  bundleZip: (v) => <BundleZipView m={v.model} />,
  weightsFile: (v) => <WeightsView m={v.model} />,
  entryFile: (v) => <EntryView m={v.model} />,
  requirementsFile: (v) => <RequirementsView m={v.model} />,
  referenceInput: (v) => <ReferenceInputView m={v.model} target={v.inference.form.outputTarget.trim()} />,
  referenceAnswer: (v) => <ReferenceAnswerView m={v.model} />,
  assetType: (v) => <AssetTypeView m={v.model} />,
  pythonVersion: (v) => <PythonVersionView m={v.model} />,
  baseModel: (v) => <BaseModelView m={v.model} />,
  datasetFile: (v) => <DatasetFileView d={v.dataset} />,
  datasetCategory: (v) => <DatasetCategoryView d={v.dataset} />,
  datasetFileRead: (v) => <DatasetFileReadView d={v.dataset} />,
}

function drawStd(f: StdField, v: QuestionViews): ReactNode {
  const view = f.form === "model" ? v.model : v.dataset
  const form = view.form as Record<string, string>
  return (
    <FieldView
      key={f.id}
      def={f}
      value={valueOf(f, { model: v.model.form, dataset: v.dataset.form })}
      onChange={(value) => (view.setForm as (next: Record<string, string>) => void)({ ...form, [f.key]: value })}
      options={{ detailType: v.dataset.detailTypeOptions }}
      keywords={{ suggestions: view.knownKeywords, onRegister: view.onRegisterKeyword }}
      prefill={v.prefill?.[f.id]}
    />
  )
}

function draw(f: FieldDef, v: QuestionViews, fields: FieldDef[]): ReactNode {
  if (f.kind !== "custom") return drawStd(f, v)
  if (f.custom === "inference") {
    // 같은 물음의 추론 칸은 한 덩이 — 첫 칸에서 한 번만 그린다
    if (fields.find((x) => x.kind === "custom" && x.custom === "inference") !== f) return null
    const show = fields.filter((x) => x.kind === "custom" && x.custom === "inference").map((x) => asInferenceField(x.id))
    return <InferenceBlock key={`inference-${f.question}`} inference={v.inference} show={show} />
  }
  return <Fragment key={f.id}>{CUSTOM_VIEWS[f.custom](v)}</Fragment>
}

export function QuestionFields({ id, views, nav, list, text }: { id: Exclude<QuestionId, "D3">; views: QuestionViews; nav: QuestionNav; list: readonly FieldDef[]; text: QuestionText }) {
  const fields = fieldsOf(id, list)
  const nodes: ReactNode[] = []
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]
    if (!f.row) {
      nodes.push(draw(f, views, fields))
      continue
    }
    // 같은 row 이름이 이어진 칸들은 한 줄(두 열)로 묶는다. 한 칸만 켜져 남으면 온 폭을 쓴다(반 폭으로 남지 않게)
    const group = [f]
    while (i + 1 < fields.length && fields[i + 1].row === f.row) group.push(fields[++i])
    nodes.push(
      <div key={`row-${f.row}`} className={group.length > 1 ? "grid gap-5 md:grid-cols-2" : "grid gap-5"}>
        {group.map((g) => draw(g, views, fields))}
      </div>,
    )
  }
  return <QuestionShell id={id} text={text} nav={nav}>{nodes}</QuestionShell>
}
