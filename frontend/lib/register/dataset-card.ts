// 등록 2 단계 데이터셋 칸의 개요 · 키워드 · 공개 범위 → 등록이 끝난 뒤 따로 보내는 몸통. React 없음.
// 상한 · 낱말 · 다듬는 법은 모델 쪽(model-card.ts)과 같은 한 곳이다 — 여기서 베끼지 않는다.
import { keywordList, summaryOf, visibilityOf, type Visibility } from "@/lib/register/model-card"

/** 화면 칸의 글 그대로. keywords 는 쉼표로 이은 한 줄, visibility 는 고르기의 낱말(공개 · 비공개). */
export type DatasetCardForm = { summary: string; keywords: string; visibility: string }

/** 서비스가 받는 몸통. 비어 있는 칸은 싣지 않는다. */
export type DatasetCardBody = { summary?: string; keywords?: string[]; visibility?: Visibility }

/** 세 칸이 모두 비면 null — 부르는 쪽이 서비스를 부르지 않는다. */
export function datasetCardBody(form: DatasetCardForm): DatasetCardBody | null {
  const summary = summaryOf(form.summary)
  const words = [...new Set(keywordList(form.keywords))]
  const visibility = visibilityOf(form.visibility)
  const body: DatasetCardBody = {
    ...(summary ? { summary } : {}),
    ...(words.length ? { keywords: words } : {}),
    ...(visibility ? { visibility } : {}),
  }
  return Object.keys(body).length ? body : null
}
