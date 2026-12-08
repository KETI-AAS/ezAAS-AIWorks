// 등록 2 단계: 이미 가진 값으로 글 칸을 미리 채운다(0256 감사 11 · 17). React 없음.
// 미리 채운 값은 칸에 그대로 들어가고 사람이 고칠 수 있다 — 칸 아래 출처 줄이 「AAS 에서」 · 「데이터셋 파일 이름에서」 를 말하고, 고치면 「직접 입력」 이 된다.
//  · AAS: 모델 개요 · 모델 키워드 · 데이터셋 키워드. 데이터셋 개요는 채우지 않는다 — 12-08 Hub 212 중 179 가 영어 낱말 하나(서브모델 설명 자리)라 소개 글이 아니다.
//    빈 자리 글(Null · None …)은 값이 아니다(키워드 Null 이 모델 30 · 데이터셋 34).
//  · 데이터셋 이름: 데이터셋 파일 이름(확장자 뺀 것). AAS 에 이름이 있으면 칸이 없다(fieldsForAas).
import { SOURCE_WORDS } from "@/lib/register/field-names"
import type { FieldId } from "@/lib/register/step2-fields"
import { isNamePlaceholder } from "@/lib/registry/dataset-name"

export type PrefillOne = { value: string; source: string }
export type Prefill = Partial<Record<FieldId, PrefillOne>>

/** AAS 에서 꺼낸 글(extractModelMeta · extractDatasetMeta 의 몇 칸). */
export type AasTexts = { modelSummary?: string; modelKeywords?: string; datasetKeywords?: string }

const usable = (raw: string | undefined): string | null => {
  const t = (raw ?? "").trim()
  return t && !isNamePlaceholder(t) ? t : null
}

/** AAS 가 준 글 중 쓸 만한 것만 칸 이름표로. */
export function aasPrefill(t: AasTexts): Prefill {
  const out: Prefill = {}
  const put = (id: FieldId, raw: string | undefined) => {
    const value = usable(raw)
    if (value) out[id] = { value, source: SOURCE_WORDS.aas }
  }
  put("summary", t.modelSummary)
  put("keywords", t.modelKeywords)
  put("dsKeywords", t.datasetKeywords)
  return out
}

/** 데이터셋 파일 이름에서 확장자를 뗀 것. 남는 글이 없으면 빈 글. */
export function datasetNameFromFile(fileName: string): string {
  const base = fileName.trim().replace(/\.[^./\\]+$/, "").trim()
  return base
}

/**
 * 칸 값을 바꿀지: 지금 값이 비었거나, 지난번에 미리 채운 값 그대로(사람이 안 고침)일 때만 새 값으로 바꾼다.
 * 사람이 고친 값은 덮지 않는다.
 */
export const mayReplace = (current: string, previous: PrefillOne | undefined): boolean =>
  !current.trim() || (previous !== undefined && current === previous.value)

/** 새로 미리 채울 값을 넣은 칸 값: 사람이 고친 값은 그대로, 아니면 새 값(없으면 빈 글 — 지난 AAS 의 값을 남기지 않는다). */
export const refill = (current: string, previous: PrefillOne | undefined, next: PrefillOne | undefined): string =>
  mayReplace(current, previous) ? (next?.value ?? "") : current

/** 칸 아래 출처 줄: 비었으면 없음 · 미리 채운 값 그대로면 그 출처 · 아니면 직접 입력. */
export function originWord(value: string, prefill: PrefillOne | undefined): string | null {
  if (!value.trim()) return null
  return prefill && value === prefill.value ? prefill.source : SOURCE_WORDS.typed
}

/** 데이터셋 이름이 물음 · 칸의 글을 그대로 적은 것이면 이름이 아니다(3100 데이터셋 13 의 이름 · 설명이 둘 다 「데이터셋 소개」). */
const NOT_A_NAME = ["데이터셋 소개", "데이터셋 이름", "데이터셋 제목", "제목", "이름", "dataset name", "dataset", "title"]

export const DATASET_NAME_RULE = "데이터셋 목록과 상세에 보이는 이름입니다 — 물음 제목(「데이터셋 소개」)이 아니라 이 데이터의 이름을 적어 주세요."

export function datasetNameGap(value: string): string | null {
  const t = value.trim().replace(/\s+/g, " ").toLowerCase()
  if (!t) return null
  return NOT_A_NAME.includes(t) ? `「${value.trim()}」 은(는) 칸 이름이라 데이터셋 이름으로 쓸 수 없습니다 — 이 데이터의 이름을 적어 주세요.` : null
}
