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

// 1단계 Hub 알림(0258): 등록 서비스 설정에 맞는 글. 설정을 모르면(옛 응답) 첨부를 말하지 않는다.
export function hubNoticeText(source: "hub" | "mirror" | null): string {
  const base = "AAS 허브의 최신 사본으로 등록용 파일을 만듭니다. 파일을 올릴 필요는 없습니다."
  if (source === "hub") return `${base} 등록할 때 AAS 허브에서 AAS 에 딸린 첨부 파일(주석 파일 등)을 받아 함께 담습니다.`
  if (source === "mirror") return `${base} 이 서버는 AAS 허브에서 첨부 파일을 받지 않게 설정돼 있어, AAS 에 딸린 첨부 파일 내용은 담기지 않습니다.`
  return base
}

/** 담은 첨부의 파일 이름 한 줄(0258). 없거나 비면 null. */
export function attachmentNamesText(names: readonly string[] | null | undefined): string | null {
  const shown = (names ?? []).map((n) => n.trim()).filter(Boolean)
  return shown.length ? shown.join(" · ") : null
}
