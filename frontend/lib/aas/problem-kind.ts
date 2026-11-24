// 데이터셋의 문제 종류(분류 · 회귀)를 AAS 에서 읽는 순수 모듈. 등록 서비스의 _pick_problem(app/dataset.py)과 같은 규칙이다 — 서비스 파일이 정본이고 규칙만 옮긴 것이다.
// 주의: 서비스와 같게 "Null" · "None" 같은 자리 표시 글도 값이 있는 것으로 센다(다른 칸의 자리 표시 걸러내기와 다르다).
import type { Submodel, SubmodelElement } from "./aas-types"

export type ProblemNote = "ambiguous" | "not_found" | null

/** 문제 종류 미리 채우기. value 는 classification · regression · "". note 는 못 골랐을 때의 까닭(칸 아래 글에 쓴다). */
export type ProblemPrefill = {
  value: string
  source: "aas" | null
  from: string | null
  raw: string | null
  note: ProblemNote
}

const KINDS = ["Classification", "Regression"] as const

const same = (a: string | undefined, b: string) => (a ?? "").toLowerCase() === b.toLowerCase()

function childOf(el: SubmodelElement, name: string): SubmodelElement | undefined {
  return Array.isArray(el.value) ? (el.value as SubmodelElement[]).find((c) => c && typeof c === "object" && same(c.idShort, name)) : undefined
}

const text = (v: unknown) => (v == null ? "" : String(v).trim())

/** 자손 Property · File · 다국어 · 범위 가운데 비지 않은 값이 하나라도 있는가(자리 표시 글도 값이다). */
function hasValue(el: SubmodelElement | undefined): boolean {
  if (!el || typeof el !== "object") return false
  const mt = el.modelType
  if (mt === "Property" || mt === "File") return text(el.value) !== ""
  if (mt === "MultiLanguageProperty") return Array.isArray(el.value) && el.value.some((v) => text((v as { text?: unknown })?.text) !== "")
  if (mt === "Range") return text(el.min) !== "" || text(el.max) !== ""
  return Array.isArray(el.value) && el.value.some((c) => hasValue(c as SubmodelElement))
}

const picked = (kind: string, how: ProblemNote = null): ProblemPrefill => ({
  value: kind.toLowerCase(),
  source: "aas",
  from: `Labeled / ${kind}`,
  raw: null,
  note: how,
})

export function problemPrefill(datasetSm: Submodel | undefined): ProblemPrefill {
  const none: ProblemPrefill = { value: "", source: null, from: null, raw: null, note: "not_found" }
  const labeled = (datasetSm?.submodelElements ?? []).find((e) => same(e.idShort, "Labeled"))
  if (!labeled) return none
  const kinds = KINDS.map((k) => ({ k, el: childOf(labeled, k) })).filter((x) => x.el !== undefined)
  const filled = kinds.filter((x) => hasValue(x.el))
  if (filled.length === 1) return picked(filled[0].k)
  if (filled.length > 1) return { ...none, note: "ambiguous" }
  return kinds.length === 1 ? picked(kinds[0].k) : none
}
