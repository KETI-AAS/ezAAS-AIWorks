// AAS 에서 읽는 등록 2단계 값: 파이썬 버전 · 바탕 모델 이름 · 프레임워크 글 · 파일 형식 글. React · fetch 없음.
// 값이 적혀 있는지 가르는 일은 모두 lib/aas/blank.ts 의 aasText 한 곳을 지난다(Null · None · - 같은 자리 글은 「안 적힘」).
// 파이썬 버전은 09ba2fc lib/aas/python-version.ts, 바탕 모델은 a9ddb1f lib/aas/base-model.ts 의 읽는 규칙 그대로다.
import { exactSubmodelKind, submodelSections, type SubmodelKind } from "@/lib/aas/ai-submodel"
import type { AasEnvironment, Submodel } from "@/lib/aas/aas-types"
import { aasText } from "@/lib/aas/blank"

type Element = { idShort?: string; modelType?: unknown; value?: unknown }

const submodelOf = (env: AasEnvironment, kind: SubmodelKind): Submodel | undefined => (env.submodels ?? []).find((s) => exactSubmodelKind(s) === kind)

/* ---- 파이썬 버전: 「python」 이 적혀 있고 3.x 하나가 분명할 때만 값이 있다. 범위나 여럿이면 모른다. ---- */

const LANGUAGE_KEYS = new Set(["programlanguage", "programminglanguage", "language"])
const RANGE = /[<>~^+]|\d\s*-\s*\d|이상|이하/

/** 언어 칸 값에서 적힌 글을 모두. 자리 글(Null · - 같은 것)은 빼고 aasText 를 지난 글만. */
function texts(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => (v && typeof v === "object" && "text" in v ? texts((v as { text: unknown }).text) : []))
  const one = aasText(value)
  return one === null ? [] : [one]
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

function collectBase(elements: Element[], out: string[]) {
  for (const el of elements) {
    if (!isCollection(el)) continue
    if (el.idShort === "TransferLearning") {
      const name = aasText(el.value.find((c) => c?.idShort === "Name")?.value)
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

// names 는 앞 순위부터 찾는다 — 앞 이름이 어디에든 있으면 뒤 이름은 보지 않는다.
function leafValue(sm: Submodel | undefined, names: readonly string[]): string {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
  const leaves = submodelSections(sm).flatMap((section) => section.rows.map((row) => ({ leaf: key(row.path ? row.path.split(" / ").at(-1)! : section.title), value: row.value })))
  for (const name of names) {
    const hit = leaves.find((l) => l.leaf === name)
    if (hit) return hit.value
  }
  return ""
}

/** 묶음의 실행 코드 도구를 고를 때 맞대는 AAS 글. 없으면 빈 글.
 * 제조 명판은 Details / AIFramework 에 적는다(엔진 prep/nameplate.py _FRAMEWORK 와 RE catalog_view.py 가 aiframework 를 먼저 본다) — 같은 순위로 읽는다. */
export const aasToolText = (env: AasEnvironment) => leafValue(submodelOf(env, "model"), ["aiframework", "framework", "frameworkname", "mlframework"])

/** 데이터셋 AAS 의 파일 형식 글. 없으면 빈 글. */
export const aasFileType = (env: AasEnvironment) => leafValue(submodelOf(env, "dataset"), ["filetype", "fileformat"])

/* ---- 프로그래밍 언어: 파이썬인가(엔진 prep/nameplate.py _language 를 따른다 · 0343 12-23) ----
 * AI 엔진은 AAS 언어 글이 파이썬이 아니면 모델 파일을 보기 전에 not_python 으로 멈춘다(prep/match.py). 화면도 같은 글로 미리 가른다.
 *  · 엔진이 받는 것은 명판 맨 위 Details 묶음이다(registry-engine app/nameplate.py COLUMNS.details). 그래서 Details 안에서만 찾는다 —
 *    ProgramLanguage · ProgrammingLanguage 를 위에서 먼저, 없으면 안쪽을 깊이 먼저 훑어 처음 맞는 것 하나. 그것이 없을 때만 Details 맨 위의 Language.
 *    여러 칸을 이어 붙이지 않는다(「3.10」 + 「English」 를 비파이썬으로 잘못 읽지 않게).
 *  · 글: 다국어 값은 en 먼저, 묶음(SMC · SML)은 안의 글을 모두 이어 붙인다({Name: R, Version: 4.3} → 「R 4.3」).
 *  · 버전 숫자만이면(「3.10」 · 「v3」) 모름, 「python」 이 들어 있으면 파이썬, 그 밖은 파이썬 아님.
 *  · 엔진과 다른 한 곳: 자리 글(「-」 · 「Null」 · 「N/A」 등 aasText 가 안 적힘으로 보는 것)은 화면이 모름으로 본다. 엔진은 그 글을 그대로 읽어
 *    파이썬 아님으로 멈춘다 — ONNX 안내가 맞는 경우가 아니라 따로 정할 일이라 여기서는 알리지 않는다. */

export type LanguageKind = "python" | "not-python" | "unknown"
export type AasLanguage = { kind: LanguageKind; /** AAS 에 적힌 글 그대로(앞뒤 공백만 뗌). 없으면 null */ raw: string | null }

const STRONG_LANGUAGE = new Set(["programlanguage", "programminglanguage"])
const ONLY_VERSION = /^v?\d+(?:\.\d+)*$/

/** 언어 글 하나 → 파이썬인가. 엔진 _language 의 첫 값(is_python)과 같다. */
export function languageKindOf(raw: string | null | undefined): LanguageKind {
  if (raw === null || raw === undefined) return "unknown"
  const low = raw.trim().toLowerCase()
  if (low === "" || ONLY_VERSION.test(low)) return "unknown"
  return low.includes("python") ? "python" : "not-python"
}

const normKey = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[\s_\-.]/g, "")
const isGroup = (el: Element | undefined) => el?.modelType === "SubmodelElementCollection" || el?.modelType === "SubmodelElementList"

/** 요소 값 → 글. 묶음은 안의 글을 모두 잇고, 다국어 값은 en 먼저(엔진 _all_text · _text). 자리 글은 빈 것으로 본다. */
function elementText(el: Element): string | null {
  if (isGroup(el)) {
    const parts = (Array.isArray(el.value) ? (el.value as Element[]) : []).map(elementText).filter((t): t is string => !!t)
    return parts.length ? parts.join(" ") : null
  }
  return aasText(el.value, "en")
}

/** 맨 위를 먼저, 없으면 안쪽을 깊이 먼저 훑어 이름이 맞는 처음 요소(엔진 _find). */
function findElement(elements: unknown, keys: ReadonlySet<string>): Element | null {
  if (!Array.isArray(elements)) return null
  const list = elements as Element[]
  const top = list.find((el) => keys.has(normKey(el?.idShort)))
  if (top) return top
  for (const el of list) {
    if (!isGroup(el)) continue
    const inner = findElement(el.value, keys)
    if (inner) return inner
  }
  return null
}

/** 모델 명판의 Details 에서 프로그래밍 언어를 읽어 파이썬인가를 가른다. Details · 칸이 없거나 비었으면 모름. */
export function aasLanguage(env: AasEnvironment): AasLanguage {
  const top = submodelOf(env, "model")?.submodelElements
  const details = Array.isArray(top) ? (top as Element[]).find((el) => el?.idShort === "Details" && isGroup(el)) : undefined
  const elements = details?.value
  const found = findElement(elements, STRONG_LANGUAGE) ?? (Array.isArray(elements) ? ((elements as Element[]).find((el) => normKey(el?.idShort) === "language") ?? null) : null)
  const raw = found ? elementText(found) : null
  return { kind: languageKindOf(raw), raw }
}
