// 등록 요청에서 2 단계 칸이 실려 가는 「요청 자리」 표. React 없음(카드 0225).
// 칸 목록(step2-fields.ts)의 `request` 가 이 표의 이름을 가리키고, 머리글 이름 · 인코딩은 여기 한 곳에만 있다.
// client.ts 의 머리글과 중계(app/api/model-registrations/route.ts)의 넘길 머리글 목록이 모두 이 표에서 나온다.
// 서비스가 받아 저장하는 자리(services/model-registry/app/main.py 의 _read_headers · 저장 함수)는 이 표 밖 한 곳이다.
import { keywordList, summaryOf, visibilityOf } from "@/lib/register/model-card"

export type RequestSlot = "datasetTitle" | "datasetDetailType" | "modelSummary" | "modelKeywords" | "modelVisibility" | "modelBaseModel"

/** 칸 값(화면에 적힌 글 그대로) → 요청 자리 값. 비어 있거나 모르는 값이면 보내지 않는다. */
export type SlotValues = Partial<Record<RequestSlot, string>>

const uri = (v: string) => (v.trim() ? encodeURIComponent(v.trim()) : null)

export const REQUEST_SLOTS: Record<RequestSlot, { header: string; encode: (value: string) => string | null }> = {
  // 2 단계 데이터셋 제목(0172 ①) — 서비스는 AAS 에 데이터셋 이름이 없을 때만 저장 이름으로 쓴다
  datasetTitle: { header: "X-Dataset-Title", encode: uri },
  // 세부 유형(0221) — UTF-8 퍼센트 인코딩(머리글은 ASCII 만). 데이터셋 태스크는 보내지 않는다 — 서비스가 문제 유형(X-Inference-Fields 의 A4) 하나로 적는다(0256 감사 10)
  datasetDetailType: { header: "X-Dataset-Detail-Type", encode: uri },
  // 모델 개요 · 키워드 · 공개 범위(0200) — 낱말은 model-card.ts 와 같다(model-card.test 가 modelCardHeaders 와 같은 출력인지 본다)
  modelSummary: { header: "X-Model-Summary", encode: (v) => { const s = summaryOf(v); return s ? encodeURIComponent(s) : null } },
  modelKeywords: {
    header: "X-Model-Keywords",
    encode: (v) => { const words = [...new Set(keywordList(v))]; return words.length ? encodeURIComponent(JSON.stringify(words)) : null },
  },
  modelVisibility: { header: "X-Visibility", encode: (v) => visibilityOf(v) ?? null },
  // 바탕 모델 이름 또는 __none__(0259) — AAS 에 이름이 있으면 화면이 빈 글로 두고, 서비스도 답을 버린다
  modelBaseModel: { header: "X-Base-Model", encode: uri },
}

/** 요청 머리글: 값이 있는 자리만. */
export function slotHeaders(values: SlotValues | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const slot of Object.keys(REQUEST_SLOTS) as RequestSlot[]) {
    const raw = values?.[slot]
    if (raw === undefined) continue
    const encoded = REQUEST_SLOTS[slot].encode(raw)
    if (encoded) out[REQUEST_SLOTS[slot].header] = encoded
  }
  return out
}

/** 중계가 서비스로 넘길 머리글(소문자) — 요청 자리 전부. */
export const SLOT_FORWARD_HEADERS: readonly string[] = (Object.keys(REQUEST_SLOTS) as RequestSlot[]).map((s) => REQUEST_SLOTS[s].header.toLowerCase())
