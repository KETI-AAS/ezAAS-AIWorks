// 등록 답의 hub_attachments 를 결과 화면 글로. React 없음. 757707f lib/register/aasx-source.ts 에서 첨부 줄만 가져왔고,
// 까닭 뒤 괄호에 붙던 내부 낱말은 뗐다. 값이 없거나 꼴이 다르면 줄을 보이지 않는다.
import type { HubAttachments } from "@/lib/data-source/contract"

// 못 담은 첨부의 까닭 낱말 → 사용자 말.
const REASON_TEXT: Record<string, string> = {
  not_in_hub_aasx: "Hub 파일에 없음",
  ambiguous_name: "같은 이름 둘",
}
const OTHER_REASON = "그 밖의 까닭"

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0

function counts(hub: unknown): HubAttachments | null {
  const h = hub as Partial<HubAttachments> | null | undefined
  return h && isCount(h.packed) && isCount(h.unmatched) ? (h as HubAttachments) : null
}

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
