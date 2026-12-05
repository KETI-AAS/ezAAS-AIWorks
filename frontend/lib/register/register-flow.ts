// 「등록」 한 번의 일: 등록 요청 → (성공하고 데이터셋 판이 정해졌으면) 데이터셋 개요 · 키워드 · 공개 범위 저장. React 없음.
// 저장이 실패해도 등록 결과는 그대로 성공이다 — 실패는 결과 화면이 한 줄과 「다시 저장」 으로 알린다.
import { saveDatasetCard, type RegResult, type Registered } from "@/lib/register/client"
import type { DatasetCardBody } from "@/lib/register/dataset-card"

/** 데이터셋 글 저장의 결과. body 는 다시 저장할 때 그대로 다시 보내려고 남긴다. error 가 null 이면 남겼다. */
export type DatasetCardOutcome = { body: DatasetCardBody; error: string | null }
export type RegisterRun = { reg: RegResult<Registered>; card: DatasetCardOutcome | null }

type SaveCard = (versionId: number, body: DatasetCardBody) => Promise<RegResult<unknown>>

/** 데이터셋 판이 정해지지 않은 등록(미정 · 번호 0)에는 저장하지 않는다 — 미정 행에 개요가 쌓이지 않게. */
export async function registerThenSaveCard(
  register: () => Promise<RegResult<Registered>>,
  body: DatasetCardBody | null,
  save: SaveCard = saveDatasetCard,
): Promise<RegisterRun> {
  const reg = await register()
  if (!reg.ok || !body || (reg.data.dataset?.aid_version_id ?? 0) <= 0) return { reg, card: null }
  const saved = await save(reg.data.ai_model_version_id, body)
  return { reg, card: { body, error: saved.ok ? null : saved.error.message } }
}

// ── 결과 화면의 「다시 저장」 ──────────────────────────────────────────────────────────────
export type CardSaveState = { phase: "failed" | "saving" | "saved"; message: string | null }

/** 결과 화면이 처음 그릴 때의 상태. 잘 남겼으면(또는 몸통이 없으면) null — 보일 것이 없다. */
export const initialCardSave = (outcome: DatasetCardOutcome | null | undefined): CardSaveState | null =>
  outcome && outcome.error !== null ? { phase: "failed", message: outcome.error } : null

export const CARD_FAILED_LINE = "데이터셋 개요 · 키워드를 남기지 못했습니다 — 등록은 됐습니다. 아래 단추로 다시 저장해 주세요."
export const CARD_SAVED_LINE = "데이터셋 개요 · 키워드를 남겼습니다."

/** 상태 → 화면에 낼 것. 단추는 남기기 전까지만 있고, 저장하는 동안은 눌리지 않는다. */
export function cardSaveView(s: CardSaveState): { line: string; message: string | null; button: { label: string; disabled: boolean } | null } {
  if (s.phase === "saved") return { line: CARD_SAVED_LINE, message: null, button: null }
  return { line: CARD_FAILED_LINE, message: s.message, button: { label: s.phase === "saving" ? "저장하는 중…" : "다시 저장", disabled: s.phase === "saving" } }
}

/** 같은 몸통을 그대로 다시 보낸다(서비스는 같은 몸통을 두 번 받아도 결과가 같다). 실패하면 서비스가 준 문구를 그대로 남긴다. */
export async function resaveDatasetCard(versionId: number, body: DatasetCardBody, save: SaveCard = saveDatasetCard): Promise<CardSaveState> {
  const r = await save(versionId, body)
  return r.ok ? { phase: "saved", message: null } : { phase: "failed", message: r.error.message }
}
