// 2단계 ② 추론 정보 카드: 성공(초록)인지 막힘(빨강 · 중립)인지, 네 칸의 지금 값과 AAS 원래 값. React 없음.
// 값을 정하는 규칙은 draft.checkDraft 에 있다 — 여기는 그 판정을 화면에 보일 모양으로 옮길 뿐이다.
import { modalityWord } from "@/lib/register/code-words"
import { NO_INFERENCE_EDIT, type AasFacts, type Draft, type DraftCheck } from "@/lib/register/draft"

export const NOT_IN_REGISTER_BADGE = "아직 등록에 반영되지 않아요"
export const NOT_IN_REGISTER_TIP = "입력한 값은 AI Works 에서 쓸 값으로 저장될 거예요. AAS 는 바꾸지 않아요. 저장하는 기능을 준비 중이라 지금은 가져온 AAS 값으로 등록돼요."

export type EditableKey = "modality" | "target" | "outputNames"

/** 사람이 보는 한 칸: 지금 값(고쳤으면 고친 값) · AAS 원래 값 · 다른가. */
export type InferenceValue = { value: string; aas: string; edited: boolean }

/** 출력 이름은 「, 」 로 이은 한 줄로 적고 읽는다. */
export const joinNames = (names: readonly string[]) => names.join(", ")

export function inferenceValues(draft: Pick<Draft, "inferenceEdit">, facts: AasFacts): Record<EditableKey, InferenceValue> {
  const edit = draft.inferenceEdit ?? NO_INFERENCE_EDIT
  const { modality, outputTarget, outputNames } = facts.prefill
  const aas = { modality: modality.value ? modalityWord(modality.value) : "", target: outputTarget.value, outputNames: joinNames(outputNames.value) }
  const of = (key: EditableKey): InferenceValue => {
    const value = edit[key] ?? aas[key]
    return { value, aas: aas[key], edited: value !== aas[key] }
  }
  return { modality: of("modality"), target: of("target"), outputNames: of("outputNames") }
}

export type InferenceCard =
  | { kind: "ok" }
  /** AAS 에 추론에 필요한 값이 없어 등록할 수 없는 막힘. chips 는 없는 항목. */
  | { kind: "missing"; title: string; message: string; chips: string[] }
  /** 화면에서 풀 수 있는 막힘(문제 유형 · 분류 값을 읽을 데이터셋 파일 · 확인 중). 글은 그대로. */
  | { kind: "pending"; title: string; message: string }

export const MISSING_TITLE = "등록 불가 · AAS 추론 정보 누락"
export const PENDING_TITLE = "추론 정보를 더 정해 주세요"

export function inferenceCardOf(facts: AasFacts, check: Pick<DraftCheck, "missing">): InferenceCard {
  const message = check.missing.find((m) => m.key === "model.inference")?.message
  if (message === undefined) return { kind: "ok" }
  const { modality, outputTarget, outputNames } = facts.prefill
  const chips = [!modality.value && "모달리티", !outputTarget.value && "타깃 열", !outputNames.value.length && "출력 이름"].filter((c): c is string => !!c)
  return chips.length ? { kind: "missing", title: MISSING_TITLE, message, chips } : { kind: "pending", title: PENDING_TITLE, message }
}
