// AAS 요소 값이 「적혀 있는가」를 가르는 한 곳. 화면이 AAS 값을 보이거나 칸에 미리 채우기 전에 모두 여기를 지난다. React · fetch 없음.
// 템플릿이 남긴 자리 글(Null · None · - 같은 것)은 값이 아니라 「안 적힘」이다. 「0」 은 진짜 숫자일 수 있어 안 적힘으로 보지 않는다.
// AAS 트리 뷰어(components/registry/aas-tree*, lib/aas/parse-aas-tree.ts)는 AAS 원본을 그대로 보이는 곳이라 이 함수를 쓰지 않는다.

/** 안 적힘으로 보는 글. 소문자로 맞춘 뒤 견준다. */
export const BLANK_WORDS: ReadonlySet<string> = new Set([
  "null", "none", "nil", "n/a", "na", "nan", "undefined", "unknown", "tbd",
  "-", "--", "\u2014", "없음", "미정", "해당 없음", "모름",
])

type Lang = { language?: unknown; text?: unknown }

/** 다국어 값(LangString 목록)에서 글 하나: 고른 말 → 다른 말(ko · en) → 첫 것. 자리 글 · 빈 글은 건너뛴다. */
function langText(list: unknown[], prefer: "ko" | "en"): string | null {
  const other = prefer === "ko" ? "en" : "ko"
  const filled = (list as Lang[]).flatMap((v) => (v && typeof v === "object" && typeof v.text === "string" && isBlankText(v.text) === false ? [{ lang: String(v.language ?? "").toLowerCase(), text: v.text.trim() }] : []))
  const pick = filled.find((v) => v.lang === prefer) ?? filled.find((v) => v.lang === other) ?? filled.find((v) => v.lang.startsWith(prefer)) ?? filled.find((v) => v.lang.startsWith(other)) ?? filled[0]
  return pick ? pick.text : null
}

const isBlankText = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ").toLowerCase()
  return t === "" || BLANK_WORDS.has(t)
}

/**
 * AAS 요소 값 → 보일 글. 글은 앞뒤 공백을 걷고, 여러 말 목록은 글 하나(기본 ko → en → 첫 것)를 고른다.
 * 비었거나 자리 글(BLANK_WORDS, 대소문자 무시)이면 null. 숫자 · 참거짓은 글로 바꾼다(0 도 값이다).
 */
export function aasText(raw: unknown, prefer: "ko" | "en" = "ko"): string | null {
  if (typeof raw === "string") return isBlankText(raw) ? null : raw.trim()
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : null
  if (typeof raw === "boolean") return String(raw)
  if (Array.isArray(raw)) return langText(raw, prefer)
  return null
}

/** 글이 안 적힘인가. aasText 의 거울이다. */
export const isBlank = (raw: unknown): boolean => aasText(raw) === null
