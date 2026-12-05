// 등록 2 단계에서 사람이 적는 모델 개요 · 키워드 · 공개 범위 → 요청 머리글 셋. React 없음.
// 상한 · 낱말은 서비스(services/model-registry/app/model_card.py)와 글자까지 같다. 글자 수는 서비스처럼 코드 포인트로 센다.
export const SUMMARY_MAX_CHARS = 500
export const KEYWORDS_MAX = 10
export const KEYWORD_MAX_CHARS = 30

export type Visibility = "public" | "private"
export const VISIBILITY_WORDS: Record<Visibility, string> = { public: "공개", private: "비공개" }

/** 화면 칸의 글 그대로. keywords 는 쉼표로 이은 한 줄, visibility 는 고르기의 낱말(공개 · 비공개). */
export type ModelCardForm = { summary: string; keywords: string; visibility: string }

const length = (text: string) => [...text].length
export const summaryOf = (text: string) => text.replace(/\r\n/g, "\n").trim()
/** 고르기의 낱말(공개 · 비공개) → 서비스 낱말. 모르는 낱말이면 undefined. */
export const visibilityOf = (word: string): Visibility | undefined =>
  (Object.keys(VISIBILITY_WORDS) as Visibility[]).find((v) => VISIBILITY_WORDS[v] === word)
export const keywordList = (text: string) => text.split(",").map((k) => k.trim()).filter(Boolean)

export function summaryGap(summary: string): string | null {
  const n = length(summaryOf(summary))
  return n > SUMMARY_MAX_CHARS ? `개요는 ${SUMMARY_MAX_CHARS}자까지 저장합니다 — 지금 ${n}자입니다.` : null
}

export function keywordsGap(keywords: string): string | null {
  const words = keywordList(keywords)
  if (words.length > KEYWORDS_MAX) return `키워드는 ${KEYWORDS_MAX}개까지 저장합니다 — 지금 ${words.length}개입니다.`
  const long = words.find((w) => length(w) > KEYWORD_MAX_CHARS)
  return long ? `키워드 하나는 ${KEYWORD_MAX_CHARS}자까지입니다 — 「${long}」 를 줄여 주세요.` : null
}

/** 비어 있는 칸의 머리글은 보내지 않는다(서비스는 없는 머리글을 저장하지 않는다). 머리글은 ASCII 만이라 UTF-8 퍼센트 인코딩. */
export function modelCardHeaders(form: ModelCardForm): Record<string, string> {
  const summary = summaryOf(form.summary)
  const words = [...new Set(keywordList(form.keywords))]
  const visibility = visibilityOf(form.visibility)
  return {
    ...(summary ? { "X-Model-Summary": encodeURIComponent(summary) } : {}),
    ...(words.length ? { "X-Model-Keywords": encodeURIComponent(JSON.stringify(words)) } : {}),
    ...(visibility ? { "X-Visibility": visibility } : {}),
  }
}
