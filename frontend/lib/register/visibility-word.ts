// 공개 범위 낱말 표(registry 0302) — 화면 낱말 「공개」 · 「비공개」 ↔ 서비스 낱말 public · private.
// 등록 요청(X-Visibility · 데이터셋 카드)과 상세 표시가 모두 이 표를 거친다(docs/오류-패턴.md 1 — 서비스 낱말을 화면에 그대로 내지 않는다).
// 순수 함수 — React 없음.

export type Visibility = "public" | "private"

const TO_SERVICE: Record<string, Visibility> = { 공개: "public", 비공개: "private" }
const TO_SCREEN: Record<Visibility, string> = { public: "공개", private: "비공개" }

/** 값이 없는 옛 등록 · 낱말 밖 값의 표시. 화면 처음 값(「공개」)으로 채우지 않는다. */
export const VISIBILITY_UNKNOWN = "기록 없음"

/** 화면 낱말 → 서비스 낱말. 표 밖이면 null(보내지 않는다). */
export function visibilityForService(screen: string): Visibility | null {
  return Object.prototype.hasOwnProperty.call(TO_SERVICE, screen) ? TO_SERVICE[screen] : null
}

/** 서비스가 준 값이 public · private 이면 그 값, 아니면 null. */
export function parseVisibility(v: unknown): Visibility | null {
  return v === "public" || v === "private" ? v : null
}

/** 서비스 낱말 → 화면 낱말. null · 낱말 밖이면 「기록 없음」. */
export function visibilityWord(v: Visibility | null | undefined): string {
  return v === "public" || v === "private" ? TO_SCREEN[v] : VISIBILITY_UNKNOWN
}

/** 등록마다 받기 값이 다를 때(0304) 데이터셋 상세의 한 줄. 어느 값이 맞는지는 말하지 않고 지금 받기가 따르는 값만 댄다. */
export function visibilityDiffersNote(v: Visibility | null | undefined): string {
  return `등록마다 공개 범위가 다릅니다 — 받기는 「${visibilityWord(v)}」 값을 따릅니다`
}
