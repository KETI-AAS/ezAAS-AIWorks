// 등록 2 단계 칸 정의 한 목록(카드 0225). React 없음.
// 칸은 여기 한 줄이다 — 화면 그리기(components/register/step2/question-fields.tsx) · 채움 판정(fieldsReady) · 등록 문의 필수 칸(gateNeeds) ·
// 요청 자리(slotValues → request-slots.ts)가 모두 이 목록을 읽는다. 칸 글(이름 · 설명 · 자리 글)은 question-text.ts 의 FIELD_TEXT 한 줄.
// 칸의 값이 사는 곳은 ModelForm · DatasetForm(form-options.ts) 그대로다 — 목록은 form · key 로 그 칸을 가리킬 뿐 상태 꼴은 바꾸지 않는다.
//
// 칸 넣고 빼기:
//  · 화면에서만 쓰는 칸: 이 목록 한 줄 + question-text.ts FIELD_TEXT 한 줄(새 칸이면 ModelForm · DatasetForm 에 이름 한 줄).
//  · 서버로 가는 칸: 위 둘 + request 자리(request-slots.ts 표 한 줄) + 서비스가 그 머리글을 받아 저장하는 한 자리.
//  · 끄기: enabled: false. 다른 물음으로: question. 순서: 줄 순서.
import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import type { DatasetCardForm } from "@/lib/register/dataset-card"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
import { datasetNameGap } from "@/lib/register/prefill"
import { REQUEST_SLOTS, type RequestSlot, type SlotValues } from "@/lib/register/request-slots"
import type { QuestionId, Ready } from "@/lib/register/question-flow"
import { inferenceFieldOk, QUESTIONS } from "@/lib/register/question-flow"
import type { InferenceCheck, InferenceGapField } from "@/lib/aas/ai-submodel"

/** 칸 이름표. 시험이 칸을 짚는 data-reg-field 값이 있는 칸은 그 값을 그대로 쓴다. */
export type FieldId =
  | "aasConfirm" | "modality" | "outputTarget" | "outputNames" | "problem" | "classValues"
  | "file" | "bundleZip" | "weights" | "entry" | "requirements" | "refInput" | "refAnswer" | "assetType" | "pyVer" | "baseModel" | "title" | "task" | "license" | "summary" | "keywords"
  | "dsFile" | "dsCategory" | "dsDetailType" | "dsFileRead" | "dsTitle" | "dsSummary" | "dsKeywords"

/** 그리는 틀이 특별한 칸(목록은 「이 물음에 있고 필수인가」만 쥐고, 그리기는 이 이름의 그림이 맡는다). inference 는 같은 물음의 inference 칸을 한 덩이로 그린다. */
export type CustomKind = "aasConfirm" | "inference" | "modelFile" | "bundleZip" | "weightsFile" | "entryFile" | "requirementsFile" | "referenceInput" | "referenceAnswer" | "assetType" | "pythonVersion" | "baseModel" | "datasetFile" | "datasetCategory" | "datasetFileRead"

/** custom 칸이 찼는지는 화면이 파일 · 추론 칸에서 계산해 넘긴다 — 이름은 그 계산의 이름. */
export type FilledBy = "inferA2" | "inferA3" | "inferA4" | "modelArtifact" | "zipFile" | "weightsFile" | "entryFile" | "refInputFile" | "refAnswerFile" | "datasetFile" | "pythonVersion"

export type OptionsKey = "tasks" | "visibility" | "detailType"

/** 목록에서 물음 D3(대조)은 비어 있다 — 0222 가 칸을 넣는다. */
export type FieldQuestion = Exclude<QuestionId, "D3">

type Base = {
  id: FieldId
  question: FieldQuestion
  required: boolean
  enabled: boolean
  /** 같은 값이 이어진 칸은 한 줄(두 열)로 그려진다. */
  row?: string
  /** 서버로 가는 칸의 요청 자리(request-slots.ts). 화면에서만 쓰면 없다. */
  request?: RequestSlot
  /** 등록이 끝난 뒤 따로 저장하는 칸(데이터셋 개요 · 키워드 · 공개 범위)이 저장 몸통의 어느 자리인가. 끄면 그 값은 몸통에서 빠진다. */
  saveAfter?: keyof DatasetCardForm
  /** true 면 등록 문 · 서버 몸통의 뼈대라 끌 수 없다(목록 시험이 지킨다). */
  core?: true
  /** true 면 사람에게 묻지 않는 칸이다 — 다른 물음의 답에서 쓰는 자리에서 계산한 값이 이 칸에 실린다(그리지도 · 채움을 따지지도 않는다). 요청 자리 · 문 · 몸통에는 그대로 남는다. */
  derived?: true
}
export type StdField = Base & { kind: "text" | "textarea" | "keywords" | "select"; options?: OptionsKey; limit?: "summary" | "keywords" | "datasetName" } & (
  | { form: "model"; key: keyof ModelForm }
  | { form: "dataset"; key: keyof DatasetForm }
)
/** formKey: 그림은 따로여도 값이 모델 칸의 글 하나인 칸 — 요청 자리 값이 거기서 나온다. */
export type CustomField = Base & { kind: "custom"; custom: CustomKind; filledBy?: FilledBy; formKey?: keyof ModelForm }
export type FieldDef = StdField | CustomField

/** 칸 정의 목록 — 줄 순서가 물음 안 그리는 순서다. */
export const FIELDS: readonly FieldDef[] = [
  // AAS 묶음
  { id: "aasConfirm", question: "A1", kind: "custom", custom: "aasConfirm", required: false, enabled: true },
  { id: "modality", question: "A2", kind: "custom", custom: "inference", filledBy: "inferA2", required: true, enabled: true, core: true },
  { id: "outputTarget", question: "A3", kind: "custom", custom: "inference", filledBy: "inferA3", required: true, enabled: true, core: true },
  { id: "outputNames", question: "A3", kind: "custom", custom: "inference", filledBy: "inferA3", required: true, enabled: true, core: true },
  { id: "problem", question: "A4", kind: "custom", custom: "inference", filledBy: "inferA4", required: true, enabled: true, core: true },
  { id: "classValues", question: "A4", kind: "custom", custom: "inference", filledBy: "inferA4", required: true, enabled: true, core: true },
  // 모델 묶음
  { id: "file", question: "M1", kind: "custom", custom: "modelFile", filledBy: "modelArtifact", required: true, enabled: true, core: true },
  { id: "assetType", question: "M1", kind: "custom", custom: "assetType", required: false, enabled: true },
  // 모델 패키지: M1 에서 고른 방법의 칸만 물음 하나씩(0237). 실행 코드 칸의 「채움」은 코드가 필요 없는 모델 파일이면 비어도 참이다.
  { id: "bundleZip", question: "MZ", kind: "custom", custom: "bundleZip", filledBy: "zipFile", required: true, enabled: true, core: true },
  { id: "weights", question: "MF", kind: "custom", custom: "weightsFile", filledBy: "weightsFile", required: true, enabled: true, core: true },
  { id: "entry", question: "ME", kind: "custom", custom: "entryFile", filledBy: "entryFile", required: true, enabled: true, core: true },
  { id: "requirements", question: "MR", kind: "custom", custom: "requirementsFile", required: false, enabled: true },
  { id: "refInput", question: "MI", kind: "custom", custom: "referenceInput", filledBy: "refInputFile", required: true, enabled: true, core: true },
  { id: "refAnswer", question: "MO", kind: "custom", custom: "referenceAnswer", filledBy: "refAnswerFile", required: true, enabled: true, core: true },
  // 파이썬 버전은 엔진이 실행 이미지를 고르는 데 쓰므로 넘길 수 없다 — AAS 가 주었거나 사람이 골랐으면 찬 것이다
  { id: "pyVer", question: "M2", kind: "custom", custom: "pythonVersion", filledBy: "pythonVersion", required: true, enabled: true, core: true },
  { id: "title", question: "M3", kind: "text", form: "model", key: "title", required: true, enabled: true, core: true },
  // 태스크는 묻지 않는다(derived): 문제 유형(A4)과 라벨 수에서 쓰는 자리에서 계산해(task-of-problem) 모델 태스크(X-Task-Type)에 싣는다(0256).
  // 데이터셋 태스크는 따로 보내지 않는다 — 서비스가 A4 하나로 적는다(0256 감사 10)
  { id: "task", question: "M3", kind: "select", options: "tasks", form: "model", key: "task", required: true, enabled: true, core: true, derived: true },
  // 바탕 모델(0259): AAS 에 이름이 있으면 묻지 않고 그 값을 잠긴 채 보인다. 선택 칸
  { id: "baseModel", question: "M3", kind: "custom", custom: "baseModel", required: false, enabled: true, request: "modelBaseModel", formKey: "baseModel" },
  { id: "summary", question: "M4", kind: "textarea", limit: "summary", form: "model", key: "summary", required: true, enabled: true, request: "modelSummary" },
  { id: "keywords", question: "M4", kind: "keywords", limit: "keywords", form: "model", key: "keywords", required: true, enabled: true, request: "modelKeywords" },
  // 데이터셋 묶음
  { id: "dsFile", question: "D1", kind: "custom", custom: "datasetFile", filledBy: "datasetFile", required: true, enabled: true, core: true },
  { id: "dsCategory", question: "D2", kind: "custom", custom: "datasetCategory", required: false, enabled: true, row: "shape" },
  { id: "dsDetailType", question: "D2", kind: "select", options: "detailType", form: "dataset", key: "detailType", required: true, enabled: true, row: "shape", request: "datasetDetailType" },
  { id: "dsFileRead", question: "D2", kind: "custom", custom: "datasetFileRead", required: false, enabled: true },
  { id: "dsTitle", question: "D4", kind: "text", limit: "datasetName", form: "dataset", key: "title", required: true, enabled: true, request: "datasetTitle" },
  { id: "dsSummary", question: "D4", kind: "textarea", limit: "summary", form: "dataset", key: "summary", required: true, enabled: true, saveAfter: "summary" },
  { id: "dsKeywords", question: "D4", kind: "keywords", limit: "keywords", form: "dataset", key: "keywords", required: true, enabled: true, saveAfter: "keywords" },
  // 공개 범위는 맨 끝에 한 번만(사람 결정 12-07): 모델은 요청 머리글, 데이터셋은 등록 뒤 저장 — 같은 칸의 값이다
  { id: "license", question: "P1", kind: "select", options: "visibility", form: "model", key: "license", required: true, enabled: true, request: "modelVisibility", saveAfter: "visibility" },
]

/** 고른 AAS 에 맞춘 칸 목록: AAS 가 데이터셋 이름을 주면 제목 칸을 끈다(0242) — 그리기 · 채움 · 요청 · 답한 줄이 이 목록을 따른다. */
export const fieldsForAas = (aasName: string | null, list: readonly FieldDef[] = FIELDS): readonly FieldDef[] =>
  aasName === null ? list : list.map((f) => (f.id === "dsTitle" ? { ...f, enabled: false } : f))

/** 그 물음에 그려지는 칸(켜진 것만, 목록 순서). 묻지 않는 칸(derived)은 그리지도 채움을 따지지도 않아 여기 없다. */
/** list 는 고른 AAS 에 맞춘 목록(fieldsForAas) 또는 시험이 칸을 끈 목록. */
export const fieldsOf = (question: QuestionId, list: readonly FieldDef[] = FIELDS): FieldDef[] => list.filter((f) => f.question === question && f.enabled && !f.derived)

export type FieldValues = {
  model: ModelForm
  dataset: DatasetForm
  /** custom 칸의 채움 — 화면이 파일 · 추론 칸에서 계산해 넘긴다. */
  filled: Readonly<Record<FilledBy, boolean>>
}

/** 목록에 있는 form · key 칸의 지금 글. */
export function valueOf(f: StdField, v: Pick<FieldValues, "model" | "dataset">): string {
  const form = (f.form === "model" ? v.model : v.dataset) as Record<string, string>
  return form[f.key]
}

/** 칸 값이 상한 · 규칙을 어긴 까닭(없으면 null) — 채움 판정과 칸 아래 줄이 같은 것을 쓴다. */
export const limitGap = (f: StdField, value: string): string | null =>
  f.limit === "summary" ? summaryGap(value) : f.limit === "keywords" ? keywordsGap(value) : f.limit === "datasetName" ? datasetNameGap(value) : null

/** 글 · 고르기 칸이 이 글로 통과하나: 필수면 찼고, 상한이 있으면 안 넘었다. 칸의 확인 표시도 이 판정을 쓴다. */
export function stdFieldOk(f: StdField, value: string): boolean {
  if (f.required && !(f.kind === "select" ? value : value.trim())) return false
  return limitGap(f, value) === null
}

/** 칸 하나가 이 값으로 「다음으로 갈 만한가」. */
function fieldOk(f: FieldDef, v: FieldValues): boolean {
  if (f.kind === "custom") return !f.required || !f.filledBy || v.filled[f.filledBy]
  return stdFieldOk(f, valueOf(f, v))
}

/** 물음의 칸이 다 찼나. 칸이 없으면 채운 것으로 본다(대조 D3 · 칸을 다 끈 물음). */
export const fieldsReady = (question: QuestionId, v: FieldValues, list: readonly FieldDef[] = FIELDS): boolean => fieldsOf(question, list).every((f) => fieldOk(f, v))

/** 물음마다 채움(question-flow 의 Ready). */
export const readyOf = (v: FieldValues, list: readonly FieldDef[] = FIELDS): Ready => Object.fromEntries(QUESTIONS.map((q) => [q.id, fieldsReady(q.id, v, list)])) as Ready

/** 칸 하나의 상태(0250 — 2 단계 「찬 것 · 남은 것」 줄): 찼다 · 남았다 · 비워 둬도 되는 선택 칸을 비웠다. */
export type FieldState = "filled" | "missing" | "skipped"

/**
 * 「찬 것 · 남은 것」 에 드는 칸: 지금 길의 물음(activeFor)에 있고 · 켜졌고 · 묻는 칸(derived 아님)이며 ·
 * 찼는지 판정이 있는 칸(글 · 고르기 칸, 또는 filledBy 가 있는 파일 · 추론 칸)이다. 판정이 없는 칸(AAS 확인 · 자산 유형 · 카테고리 · 고른 파일 · requirements)은 세지 않는다.
 */
export const countedFields = (questions: readonly QuestionId[], list: readonly FieldDef[] = FIELDS): FieldDef[] =>
  list.filter((f) => f.enabled && !f.derived && questions.includes(f.question) && (f.kind !== "custom" || !!f.filledBy))

/**
 * 칸마다 상태. 판정은 다음으로 가는 판정(fieldOk)과 같다 — 다만 비어 있어도 통과하는 칸(비필수 글 칸 · 실행 코드가 필요 없을 때의 실행 코드 ·
 * 고르지 않은 기준 답)은 「찬 것」 으로 세지 않고 skipped 로 둔다. given 은 그런 파일 칸에 사람이 실제로 무엇을 넣었나.
 */
export function fieldStatesOf(
  v: FieldValues & { given: Readonly<Partial<Record<FilledBy, boolean>>>; inference: InferenceCheck },
  questions: readonly QuestionId[],
  list: readonly FieldDef[] = FIELDS,
): { field: FieldDef; state: FieldState }[] {
  return countedFields(questions, list).map((f) => {
    // 추론 칸은 한 물음에 둘씩 있어 물음 판정(filledBy)을 함께 쓰면 칸마다 틀린다 — 칸 하나씩 inferenceFieldOk(칸의 확인 표시와 같은 판정)로 본다.
    // 회귀면 라벨 칸은 꺼져 있다(쓰지 않음 · 「비워 둠」).
    if (f.kind === "custom" && f.custom === "inference") {
      const id = f.id as InferenceGapField
      if (id === "classValues" && v.inference.problem === "regression") return { field: f, state: "skipped" as const }
      return { field: f, state: inferenceFieldOk(id, v.inference) ? ("filled" as const) : ("missing" as const) }
    }
    const ok = fieldOk(f, v)
    const empty = f.kind === "custom" ? (f.filledBy !== undefined && v.given[f.filledBy] === false) : !valueOf(f, v).trim()
    const state: FieldState = !ok ? "missing" : empty ? "skipped" : "filled"
    return { field: f, state }
  })
}

/** 켜진 칸의 이름표 — 등록 문(registerGate)이 개요 · 키워드 상한을 볼지 정한다. 끈 칸은 문도 보지 않는다. */
export const enabledFieldIds = (list: readonly FieldDef[] = FIELDS): ReadonlySet<FieldId> => new Set(list.filter((f) => f.enabled).map((f) => f.id))

/** 요청 자리 값: 켜진 칸 중 request 가 있는 것의 글. 끈 칸은 서버로 가지 않는다. */
export function slotValues(v: Pick<FieldValues, "model" | "dataset">, list: readonly FieldDef[] = FIELDS): SlotValues {
  const out: SlotValues = {}
  for (const f of list) {
    if (!f.enabled || !f.request) continue
    if (f.kind !== "custom") out[f.request] = valueOf(f, v)
    else if (f.formKey) out[f.request] = v.model[f.formKey] ?? ""
  }
  return out
}

/** 등록 뒤 따로 저장하는 데이터셋 글의 칸 값: 켜진 칸(saveAfter)만 싣고 끈 칸은 빈 글이다 — datasetCardBody 가 빈 칸을 빼고, 셋 다 비면 저장을 부르지 않는다. */
export function datasetCardValues(v: Pick<FieldValues, "model" | "dataset">, list: readonly FieldDef[] = FIELDS): DatasetCardForm {
  const out: DatasetCardForm = { summary: "", keywords: "", visibility: "" }
  for (const f of list) if (f.enabled && f.kind !== "custom" && f.saveAfter) out[f.saveAfter] = valueOf(f, v)
  return out
}

/** 켜진 칸이 서버로 싣는 머리글 이름 — 목록에서 나온 것(시험이 중계 목록 · client 와 맞는지 본다). */
export const requestHeadersOf = (list: readonly FieldDef[] = FIELDS): string[] =>
  [...new Set(list.filter((f) => f.enabled && f.request).map((f) => f.request as RequestSlot))].map((s) => REQUEST_SLOTS[s].header)
