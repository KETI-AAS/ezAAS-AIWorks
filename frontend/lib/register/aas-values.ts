// AAS 에서 읽는 등록 2단계 값: 파이썬 버전 · 바탕 모델 이름 · 프레임워크 글 · 파일 형식 글. React · fetch 없음.
// 파이썬 버전은 09ba2fc lib/aas/python-version.ts, 바탕 모델은 a9ddb1f lib/aas/base-model.ts 의 읽는 규칙 그대로다.
import { exactSubmodelKind, submodelSections, type SubmodelKind } from "@/lib/aas/ai-submodel"
import type { AasEnvironment, Submodel } from "@/lib/aas/aas-types"

type Element = { idShort?: string; modelType?: unknown; value?: unknown }

const submodelOf = (env: AasEnvironment, kind: SubmodelKind): Submodel | undefined => (env.submodels ?? []).find((s) => exactSubmodelKind(s) === kind)

/* ---- 파이썬 버전: 「python」 이 적혀 있고 3.x 하나가 분명할 때만 값이 있다. 범위나 여럿이면 모른다. ---- */

const LANGUAGE_KEYS = new Set(["programlanguage", "programminglanguage", "language"])
const RANGE = /[<>~^+]|\d\s*-\s*\d|이상|이하/

function texts(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (!Array.isArray(value)) return []
  return value.flatMap((v) => (v && typeof v === "object" && "text" in v ? texts((v as { text: unknown }).text) : []))
}

function collectLanguage(elements: unknown, out: string[]) {
  if (!Array.isArray(elements)) return
  for (const el of elements as Element[]) {
    const key = (el?.idShort ?? "").toLowerCase().replace(/[\s_\-.]/g, "")
    if (LANGUAGE_KEYS.has(key)) out.push(...texts(el.value))
    if (el?.modelType === "SubmodelElementCollection" || el?.modelType === "SubmodelElementList") collectLanguage(el.value, out)
  }
}

export function pythonVersionOf(raw: string): string | null {
  const low = raw.toLowerCase()
  if (!low.includes("python") || RANGE.test(low.replace("python", ""))) return null
  const found = new Set(Array.from(low.matchAll(/3\.(\d{1,2})/g), (m) => `3.${Number(m[1])}`))
  return found.size === 1 ? [...found][0] : null
}

export function aasPythonVersion(env: AasEnvironment): string | null {
  const found: string[] = []
  collectLanguage(submodelOf(env, "model")?.submodelElements, found)
  return found.length > 0 ? pythonVersionOf(found.join(" ")) : null
}

/* ---- 바탕 모델: AITypeSpecificInformation 안 어느 깊이든 TransferLearning/Name. 서로 다른 이름이 둘 이상이면 모른다. ---- */

const isCollection = (el: Element | undefined): el is Element & { value: Element[] } => el?.modelType === "SubmodelElementCollection" && Array.isArray(el.value)

/** 글 또는 여러 말 값에서 글 하나(ko → en → 첫 것). */
function textOf(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null
  if (!Array.isArray(value)) return null
  const filled = (value as { language?: string; text?: unknown }[]).filter((v) => typeof v?.text === "string" && (v.text as string).trim())
  const pick = filled.find((v) => v.language === "ko") ?? filled.find((v) => v.language === "en") ?? filled[0]
  return pick ? (pick.text as string).trim() : null
}

function collectBase(elements: Element[], out: string[]) {
  for (const el of elements) {
    if (!isCollection(el)) continue
    if (el.idShort === "TransferLearning") {
      const name = textOf(el.value.find((c) => c?.idShort === "Name")?.value)
      if (name) out.push(name)
    }
    collectBase(el.value, out)
  }
}

export function aasBaseModel(env: AasEnvironment): string | null {
  const elements = submodelOf(env, "model")?.submodelElements
  const top: Element[] = Array.isArray(elements) ? elements : []
  const specific = top.find((el) => el?.idShort === "AITypeSpecificInformation")
  const found: string[] = []
  if (isCollection(specific)) collectBase(specific.value, found)
  return new Set(found).size === 1 ? found[0] : null
}

/* ---- 잎 하나를 이름으로 찾기: 프레임워크(모델 명판) · 파일 형식(데이터셋) ---- */

function leafValue(sm: Submodel | undefined, names: readonly string[]): string {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
  for (const section of submodelSections(sm)) {
    for (const row of section.rows) {
      const leaf = row.path ? row.path.split(" / ").at(-1)! : section.title
      if (names.includes(key(leaf))) return row.value
    }
  }
  return ""
}

/** 묶음의 실행 코드 도구를 고를 때 맞대는 AAS 글. 없으면 빈 글. */
export const aasToolText = (env: AasEnvironment) => leafValue(submodelOf(env, "model"), ["framework", "frameworkname", "mlframework"])

/** 데이터셋 AAS 의 파일 형식 글. 없으면 빈 글. */
export const aasFileType = (env: AasEnvironment) => leafValue(submodelOf(env, "dataset"), ["filetype", "fileformat"])
