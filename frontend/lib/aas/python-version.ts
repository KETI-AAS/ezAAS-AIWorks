// AAS 모델 명판이 밝힌 파이썬 버전(카드 0226). 엔진 prep/nameplate.py 의 _language 와 같은 뜻으로 읽는다:
// 「python」 이 적혀 있고 3.x 하나가 분명할 때만 값이 있다 — 범위(>=3.8 · 3.8+ · 3.8 ~ 3.12)나 여럿이면 모른다.
type Element = { idShort?: string; modelType?: unknown; value?: unknown }

const KEYS = new Set(["programlanguage", "programminglanguage", "language"])
const RANGE = /[<>~^+]|\d\s*-\s*\d|이상|이하/

function texts(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (!Array.isArray(value)) return []
  return value.flatMap((v) => (v && typeof v === "object" && "text" in v ? texts((v as { text: unknown }).text) : []))
}

function collect(elements: unknown, out: string[]) {
  if (!Array.isArray(elements)) return
  for (const el of elements as Element[]) {
    const key = (el?.idShort ?? "").toLowerCase().replace(/[\s_\-.]/g, "")
    if (KEYS.has(key)) out.push(...texts(el.value))
    if (el?.modelType === "SubmodelElementCollection" || el?.modelType === "SubmodelElementList") collect(el.value, out)
  }
}

export function pythonVersionOf(raw: string): string | null {
  const low = raw.toLowerCase()
  if (!low.includes("python") || RANGE.test(low.replace("python", ""))) return null
  const found = new Set(Array.from(low.matchAll(/3\.(\d{1,2})/g), (m) => `3.${Number(m[1])}`))
  return found.size === 1 ? [...found][0] : null
}

export function aasPythonVersion(submodel: { submodelElements?: unknown } | null | undefined): string | null {
  const found: string[] = []
  collect(submodel?.submodelElements, found)
  return found.length > 0 ? pythonVersionOf(found.join(" ")) : null
}
