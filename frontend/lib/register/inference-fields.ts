// 등록 2 단계 「추론에 필요한 정보」 세 칸(입력 종류 · 출력 대상 · 출력 이름)의 값 · 출처 · 요청 몸통. React 없음.
// AAS 에서 미리 채운 값과 같으면 출처 aas, 사용자가 바꾸거나 새로 적었으면 screen. AAS 자료 자체는 바꾸지 않는다.
import { SOURCE_WORDS } from "@/lib/register/field-names"
import type { InferenceGapField, InferencePrefill } from "@/lib/aas/ai-submodel"

export type FieldSource = "aas" | "screen"

/** 요청 머리글(X-Inference-Fields)에 실리는 몸통. 칸 이름은 서비스 쪽 이름 그대로다. */
export type InferenceFieldsBody = {
  modality: { value: string; source: FieldSource }
  output_target: { value: string; source: FieldSource }
  output_dimensions: { value: string[]; source: FieldSource }
  problem: { value: string; source: FieldSource }
  class_values: { value: string[]; source: "screen" } // 회귀면 []. AAS 에 값 짝이 없어 늘 화면 값이다
}

/** 화면 칸의 글. 출력 이름은 ";" 로 이은 한 줄. */
export type InferenceForm = { modality: string; outputTarget: string; outputNames: string; problem: string; classValues: string }

export const EMPTY_INFERENCE_FORM: InferenceForm = { modality: "", outputTarget: "", outputNames: "", problem: "", classValues: "" }

/** 고를 수 있는 입력 종류. 엔진이 받는 것은 이 셋뿐이다. */
export const MODALITY_OPTIONS: { value: string; label: string }[] = [
  { value: "tabular", label: "정형 데이터" },
  { value: "image", label: "이미지" },
  { value: "audio", label: "소리" },
]

/** 어긋남 고침에서 고르는 도구(프레임워크). 서비스 AI_FRAMEWORKS · 엔진 env_profile(deployengine 0197)과 같은 여덟 낱말이다. 글은 제품 이름(고유명사). */
export const AI_FRAMEWORK_OPTIONS: { value: string; label: string }[] = [
  { value: "sklearn", label: "scikit-learn" },
  { value: "catboost", label: "CatBoost" },
  { value: "xgboost", label: "XGBoost" },
  { value: "lightgbm", label: "LightGBM" },
  { value: "onnx", label: "ONNX" },
  { value: "pytorch", label: "PyTorch" },
  { value: "tensorflow", label: "TensorFlow" },
  { value: "keras", label: "Keras" },
]

/** 문제 종류. 분류면 클래스 값이 필요하고 회귀면 없다. */
export const PROBLEM_OPTIONS: { value: string; label: string }[] = [
  { value: "classification", label: "분류" },
  { value: "regression", label: "회귀" },
]

/** ";" 로 나눠 앞뒤 공백을 걷고 빈 조각은 뺀다. 겹치는 이름은 그대로 둔다(inferenceFieldsGap 이 막는다). */
export function parseOutputNames(text: string): string[] {
  return text.split(";").map((s) => s.trim()).filter(Boolean)
}

export function formFromPrefill(p: InferencePrefill): InferenceForm {
  return { modality: p.modality.value, outputTarget: p.outputTarget.value, outputNames: p.outputNames.value.join(";"), problem: p.problem.value, classValues: "" }
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

/** 지금 칸의 값이 AAS 에서 미리 채운 값 그대로인가. AAS 가 못 준 칸(source 가 null)은 늘 아니다. */
export function unchanged(form: InferenceForm, p: InferencePrefill) {
  return {
    modality: p.modality.source === "aas" && form.modality === p.modality.value,
    outputTarget: p.outputTarget.source === "aas" && form.outputTarget.trim() === p.outputTarget.value,
    outputNames: p.outputNames.source === "aas" && sameList(parseOutputNames(form.outputNames), p.outputNames.value),
    problem: p.problem.source === "aas" && form.problem === p.problem.value,
  }
}

/**
 * 화면에서 못 바꾸는 칸. 입력 종류 · 출력 이름 · 라벨은 엔진이 AAS 값을 먼저 읽어, 화면에서 바꾸면 엔진은 AAS 값을 쓰고 어긋남만 기록한다.
 * 그래서 AAS 에서 엔진이 읽는 꼴로 미리 채운 칸(source 가 aas)만 잠근다. 읽을 수 없는 AAS 글(source null, raw 만 있음)이나 빈 칸은 사람이 채운다.
 * 라벨(classPrefill = AAS Labeled / Classification / Labels 의 클래스 이름, 엔진 output_dataset _class_labels 와 같은 읽기)은 두 개 이상일 때만 잠근다 —
 * 하나뿐인 값을 잠그면 분류는 라벨 두 개 이상 규칙에 걸려 사람이 막다른 곳에 선다.
 * 출력 대상 · 문제 종류는 화면 값이 이기므로 잠그지 않는다(출력 대상의 첨부 annotation 은 서비스가 읽어 화면이 값을 모른다).
 */
export function lockedFields(p: InferencePrefill, classPrefill = ""): { modality: boolean; outputNames: boolean; classValues: boolean } {
  return {
    modality: p.modality.source === "aas" && p.modality.value !== "",
    outputNames: p.outputNames.source === "aas" && p.outputNames.value.length > 0,
    classValues: parseOutputNames(classPrefill).length >= 2,
  }
}

export function toInferenceBody(form: InferenceForm, p: InferencePrefill): InferenceFieldsBody {
  const same = unchanged(form, p)
  const src = (b: boolean): FieldSource => (b ? "aas" : "screen")
  return {
    modality: { value: form.modality, source: src(same.modality) },
    output_target: { value: form.outputTarget.trim(), source: src(same.outputTarget) },
    output_dimensions: { value: parseOutputNames(form.outputNames), source: src(same.outputNames) },
    problem: { value: form.problem, source: src(same.problem) },
    class_values: { value: form.problem === "classification" ? parseOutputNames(form.classValues) : [], source: "screen" },
  }
}

const RAW_LIMIT = 60

/** 칸 아래 작은 출처 줄. 보일 말이 없으면 null. */
export function originLine(args: { current: string; unchanged: boolean; from: string | null; raw: string | null; emptyNote?: string | null }): string | null {
  const { current, unchanged: same, raw, emptyNote } = args
  if (same) return SOURCE_WORDS.aas
  if (current.trim()) return SOURCE_WORDS.typed
  if (raw) {
    const text = raw.length > RAW_LIMIT ? `${raw.slice(0, RAW_LIMIT)}…` : raw
    return `AAS 글: "${text}" — AI 엔진이 읽을 수 없는 꼴이라 직접 고르세요`
  }
  return emptyNote ?? null
}

export const PROBLEM_NOTES = {
  ambiguous: "AAS 에 분류 · 회귀가 둘 다 적혀 있어 고르지 못했습니다 — 직접 고르세요",
  not_found: "AAS 에서 문제 유형을 찾지 못했습니다 — 직접 고르세요",
} as const

/**
 * 칸 아래에 보일 까닭. 막힌 칸(inferenceFieldsGapDetail 의 field)이 이 칸이고 사람이 그 칸을 만졌을 때만 글이 나온다.
 * 안 만진 빈 칸은 null — 그 까닭은 칸 묶음 아래 한 줄로 보인다. 규칙은 inferenceFieldsGapDetail 한 곳에만 있다.
 */
export function fieldReason(
  detail: { field: InferenceGapField; reason: string } | null,
  touched: ReadonlySet<InferenceGapField>,
  field: InferenceGapField,
): string | null {
  return detail && detail.field === field && touched.has(field) ? detail.reason : null
}

/** 3 단계 「등록」 꺼진 까닭 줄 옆에 따로 보탤 추론 칸 까닭. 까닭 줄이 이미 그 글이거나 추론 칸 막힘이 없으면 null. */
export function extraInferenceReason(gate: { ok: true } | { ok: false; reason: string }, gap: string | null): string | null {
  return !gate.ok && gap && gate.reason !== gap ? gap : null
}
