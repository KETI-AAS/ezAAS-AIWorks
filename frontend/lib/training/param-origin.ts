// 하이퍼파라미터 칸의 처음 값과 출처. 순수 모듈.
// 처음 값: 모델 AAS 학습 설정에 그 칸 이름이 있으면 그 값 그대로(범위 밖이어도 바꾸지 않는다 — 칸 오류로 보인다), 없으면 엔진 기본값.
// 출처 글은 칸의 지금 글자를 처음 값과 맞대어 정한다: AAS 에서 · 엔진 기본값 · 직접 입력(낱말은 등록 화면의 SOURCE_WORDS).
// AAS 안 경로 · 엔진 칸 이름은 화면 글에 넣지 않는다(영어 낱말) — 경로는 출처 줄의 data-from 에만 둔다.
import { SOURCE_WORDS } from "@/lib/register/field-names"

import type { AasHyperparameters } from "./aas-hyperparameters"
import { parseParam, toNumber, type ParamField } from "./params"

export type ParamOrigin = { source: "aas"; aasText: string; from: string } | { source: "default" }

export type ParamPrefill = {
  texts: Record<string, string>
  origins: Record<string, ParamOrigin>
  // 칸 출처 위에 한 줄로 보일 글. AAS 를 못 읽었으면 그 까닭, AAS 에만 있는 이름이 있으면 그 이름들.
  notes: string[]
}

export function prefillParams(fields: ParamField[], aas: AasHyperparameters | null): ParamPrefill {
  const texts: Record<string, string> = {}
  const origins: Record<string, ParamOrigin> = {}
  const notes: string[] = []
  const found = aas?.kind === "found" ? aas : null
  for (const f of fields) {
    const text = found?.values[f.name]
    if (found && text !== undefined) {
      texts[f.name] = text
      origins[f.name] = { source: "aas", aasText: text, from: found.from }
    } else {
      texts[f.name] = f.defaultText
      origins[f.name] = { source: "default" }
    }
  }
  if (aas?.kind === "none") notes.push(aas.reason)
  if (found) {
    const known = new Set(fields.map((f) => f.name))
    const extra = Object.keys(found.values).filter((n) => !known.has(n))
    if (extra.length > 0) notes.push(`모델 AAS 학습 설정 값 가운데 ${extra.length}개는 이 알고리즘의 칸이 아니어서 쓰지 않았습니다.`)
    if (found.skipped > 0) notes.push(`모델 AAS 학습 설정 글 가운데 ${found.skipped}조각은 「이름=값」 으로 읽지 못해 쓰지 않았습니다.`)
  }
  return { texts, origins, notes }
}

// 같은 숫자면 글자가 달라도 같다(0.05 와 0.050).
function sameText(a: string, b: string): boolean {
  const x = toNumber(a)
  const y = toNumber(b)
  return x !== null && y !== null ? x === y : a.trim() === b.trim()
}

function initialText(f: ParamField, origin: ParamOrigin | undefined): string {
  return origin?.source === "aas" ? origin.aasText : f.defaultText
}

/** 칸 아래 출처 한 줄. */
export function paramSourceText(f: ParamField, origin: ParamOrigin | undefined, current: string): string {
  const first = initialText(f, origin)
  if (sameText(current, first)) return origin?.source === "aas" ? `출처: ${SOURCE_WORDS.aas} (모델 학습 설정)` : `출처: 엔진 기본값 ${f.defaultText}`
  return origin?.source === "aas" ? `출처: ${SOURCE_WORDS.typed} · AAS 값은 ${origin.aasText}` : `출처: ${SOURCE_WORDS.typed} · 엔진 기본값은 ${f.defaultText}`
}

/** AAS 에서 온 값이 손대지 않은 채 엔진 범위 밖이면 그 칸 오류 글(열자마자 보이게). 아니면 null. */
export function prefillError(f: ParamField, origin: ParamOrigin | undefined, current: string, algorithm: string): string | null {
  if (origin?.source !== "aas" || !sameText(current, origin.aasText)) return null
  const r = parseParam(f, current, algorithm)
  return r.ok ? null : `${r.message} (모델 AAS 학습 설정 값 ${origin.aasText})`
}

/** 손댄 칸이 있나 — 처음 값(AAS 값 또는 엔진 기본값)과 지금 글자가 다른 칸. */
export function anyEdited(fields: ParamField[], texts: Record<string, string>, origins: Record<string, ParamOrigin>): boolean {
  return fields.some((f) => !sameText(texts[f.name] ?? "", initialText(f, origins[f.name])))
}

/** 요청 본문의 hyperparameters_source. AAS 에서 온 칸이 없거나 실을 값이 없으면 null — 예전 본문 그대로(엔진이 user · default 로 적는다). */
export function hyperparametersSource(
  fields: ParamField[],
  texts: Record<string, string>,
  origins: Record<string, ParamOrigin>,
  sent: Record<string, unknown>,
): "aas" | "user" | null {
  if (Object.keys(sent).length === 0) return null
  if (!fields.some((f) => origins[f.name]?.source === "aas")) return null
  return anyEdited(fields, texts, origins) ? "user" : "aas"
}
