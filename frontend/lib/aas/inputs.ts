// AI 이름판의 Inputs/DimensionN 을 입력 정의로 읽는 순수 모듈. React · fetch 없음.
// 읽는 꼴은 데이터셋 엔진의 전처리(aas_input_spec)와 같다: Dimension<번호>/Information 이 「이름: 설명」 이고, 단위는 개념 설명(ConceptDescription), 범위는 Range.
// 이름 · 설명이 무엇이든 여기서 거절하지 않는다 — 어긋남을 보여 주는 것이 목적이라 읽히는 만큼만 돌려준다.
import { aasText } from "./blank"
import type { AasEnvironment, Submodel, SubmodelElement } from "./aas-types"

/** 이름판에 적힌 입력 하나. 모르는 것은 빈 글. index 는 Dimension 뒤 번호(없으면 null). */
export type AasInput = { name: string; meaning: string; unit: string; range: string; index: number | null }
export type AasInputs = { items: AasInput[]; /** 모든 입력이 번호를 가져 순서를 믿을 수 있나 */ ordered: boolean }

export const NO_AAS_INPUTS: AasInputs = { items: [], ordered: false }

const keyOf = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")
const isContainer = (el: SubmodelElement) => el.modelType === "SubmodelElementCollection" || el.modelType === "SubmodelElementList"
const kids = (el: SubmodelElement | undefined): SubmodelElement[] => (el && isContainer(el) && Array.isArray(el.value) ? (el.value as SubmodelElement[]) : [])
const childOf = (els: SubmodelElement[], key: string) => els.find((e) => keyOf(e.idShort) === key)

function leaf(el: SubmodelElement | undefined): string {
  if (!el || isContainer(el)) return ""
  if (el.modelType === "Range") {
    const [min, max] = [aasText(el.min), aasText(el.max)]
    return min && max ? `${min}~${max}` : ""
  }
  return aasText(el.value) ?? ""
}

/** 「이름: 설명」 → 이름 · 설명. 콜론이 없으면 글 전체가 이름이다. */
export function splitInformation(text: string): { name: string; meaning: string } {
  const at = text.search(/[:：]/)
  if (at < 0) return { name: text.trim(), meaning: "" }
  return { name: text.slice(0, at).trim(), meaning: text.slice(at + 1).trim() }
}

/** 개념 설명(CD)의 IEC 61360 단위 글. 못 찾으면 빈 글. */
function unitFromConcept(env: AasEnvironment, el: SubmodelElement | undefined): string {
  const ids = (el?.semanticId?.keys ?? []).map((k) => (k?.value ?? "").trim()).filter(Boolean)
  for (const cd of env.conceptDescriptions ?? []) {
    if (!cd.id || !ids.includes(cd.id)) continue
    const specs = (cd as { embeddedDataSpecifications?: { dataSpecificationContent?: { unit?: unknown } }[] }).embeddedDataSpecifications ?? []
    for (const s of specs) {
      const unit = aasText(s?.dataSpecificationContent?.unit)
      if (unit) return unit
    }
  }
  return ""
}

/** 이름판 서브모델의 Inputs 아래 Dimension<번호> 들. 번호 순. Inputs 가 없거나 Dimension 이 없으면 빈 목록. */
export function inputsOf(env: AasEnvironment, modelSm: Submodel | undefined): AasInputs {
  const root = childOf(modelSm?.submodelElements ?? [], "inputs")
  const dims = kids(root)
    .map((el) => ({ el, m: /^dimension(\d*)$/.exec(keyOf(el.idShort)) }))
    .filter((d): d is { el: SubmodelElement; m: RegExpExecArray } => d.m !== null && isContainer(d.el))
    .sort((a, b) => Number(a.m[1] || 0) - Number(b.m[1] || 0))
  const items: AasInput[] = []
  for (const { el, m } of dims) {
    const info = childOf(kids(el), "information")
    const text = leaf(info)
    if (!text) continue
    const { name, meaning } = splitInformation(text)
    if (!name) continue
    const range = leaf(kids(el).find((c) => c.modelType === "Range" || keyOf(c.idShort) === "range"))
    const unit = unitFromConcept(env, info) || unitFromConcept(env, el) || leaf(childOf(kids(el), "unit"))
    items.push({ name, meaning, unit, range, index: m[1] ? Number(m[1]) : null })
  }
  return { items, ordered: items.length > 0 && items.every((i) => i.index !== null) }
}
