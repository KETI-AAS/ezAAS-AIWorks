// 등록 응답의 aasx_source(서비스가 AASX 를 어디서 얻었나)를 결과 화면 한 줄 글로 바꾼다. React 없음. 모르는 값 · 없는 값은 줄을 보이지 않는다.
// mirror+hub(서버2 포장에 Hub 첨부를 보탬)는 hub_attachments 의 셈을 글에 싣는다(카드 0155).
import type { HubAttachments } from "@/lib/register/client"

const TEXT: Record<"hub" | "mirror" | "upload", string> = {
  hub: "Hub 에서 받음", // 옛 응답(Hub AASX 를 그대로 저장하던 때)
  mirror: "서버2 사본으로 만듦",
  upload: "올린 파일",
}

// 못 담은 첨부의 까닭 낱말 → 사용자 말. 낱말은 괄호로 곁에 둔다. 모르는 낱말은 낱말 그대로.
const REASON_TEXT: Record<string, string> = {
  not_in_hub_aasx: "Hub 파일에 없음",
  ambiguous_name: "같은 이름 둘",
}

const rank = (word: string) => {
  const i = Object.keys(REASON_TEXT).indexOf(word)
  return i < 0 ? Object.keys(REASON_TEXT).length : i
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0

function counts(hub: unknown): HubAttachments | null {
  const h = hub as Partial<HubAttachments> | null | undefined
  return h && isCount(h.packed) && isCount(h.unmatched) ? (h as HubAttachments) : null
}

export function aasxSourceText(source: unknown, hub?: unknown): string | null {
  if (source === "mirror+hub") {
    const c = counts(hub)
    if (!c) return "서버2 포장 · Hub 첨부"
    return `서버2 포장 · Hub 첨부 ${c.packed} 건${c.unmatched > 0 ? ` · 못 담은 ${c.unmatched} 건` : ""}`
  }
  return typeof source === "string" && Object.hasOwn(TEXT, source) ? TEXT[source as keyof typeof TEXT] : null
}

/** 못 담은 첨부가 있을 때만 까닭 한 줄(예 「Hub 파일에 없음 1 (not_in_hub_aasx) · 같은 이름 둘 1 (ambiguous_name)」). 없으면 null. */
export function aasxUnmatchedReasonText(hub: unknown): string | null {
  const c = counts(hub)
  if (!c || c.unmatched <= 0) return null
  const parts = Object.entries(c.unmatched_reasons ?? {})
    .filter(([, n]) => isCount(n) && n > 0)
    .sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : 1)) // 아는 낱말이 먼저(위 표 순서)
    .map(([word, n]) => `${Object.hasOwn(REASON_TEXT, word) ? REASON_TEXT[word] : "그 밖의 까닭"} ${n} (${word})`)
  return parts.length > 0 ? parts.join(" · ") : null
}

// ---- 12-18 합침: 우리 0329 결과 화면이 쓰는 두 줄(까닭 뒤 내부 낱말 없음 · 모르는 낱말은 「그 밖의 까닭」 으로 한데 셈). 위의 REASON_TEXT · counts · isCount 를 같이 쓴다.
const OTHER_REASON = "그 밖의 까닭"
/** 「2건 · 못 담은 1건」. 첨부 정보가 없으면 null. */
export function attachmentLine(hub: unknown): string | null {
  const c = counts(hub)
  if (!c) return null
  return `${c.packed}건${c.unmatched > 0 ? ` · 못 담은 ${c.unmatched}건` : ""}`
}

/** 못 담은 첨부가 있을 때만 까닭 한 줄(「Hub 파일에 없음 1 · 같은 이름 둘 1」). 모르는 낱말은 한데 센다. */
export function unmatchedReasonLine(hub: unknown): string | null {
  const c = counts(hub)
  if (!c || c.unmatched <= 0) return null
  const sums = new Map<string, number>()
  for (const [word, n] of Object.entries(c.unmatched_reasons ?? {})) {
    if (!isCount(n) || n === 0) continue
    const text = Object.hasOwn(REASON_TEXT, word) ? REASON_TEXT[word] : OTHER_REASON
    sums.set(text, (sums.get(text) ?? 0) + n)
  }
  const order = [...Object.values(REASON_TEXT), OTHER_REASON]
  const parts = order.filter((t) => sums.has(t)).map((t) => `${t} ${sums.get(t)}`)
  return parts.length > 0 ? parts.join(" · ") : null
}
