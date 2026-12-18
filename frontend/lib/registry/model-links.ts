// 출처: develop 535096b frontend/lib/registry/model-links.ts 그대로
// 모델로 가는 주소를 만드는 곳은 여기 하나다(0167). 순수 함수 — 서버 · 브라우저 어디서나 쓴다.
// 주소의 reg-N 은 어디서나 모델 **버전 번호** N 하나의 뜻이다.
//   상세   /models/reg-N         그 버전이 속한 모델을 보이고 N 번 버전을 고른 채로 연다(첫 버전 번호로 만든 옛 주소는 첫 버전을 고른 상세).
//   작업대 /models/reg-N/deploy  N 번 버전의 추론 작업대.
// 목록의 「모델 한 줄」 은 그 모델의 대표 버전으로 가리킨다 — 지금 규칙은 첫 버전이고, 바꾸려면 representativeVersionId 한 줄만 바꾼다.
import { modelEntryId } from "./catalog-ids"

/** 모델 한 줄(목록 · 찾아보기 · 짝 · 데이터셋 상세의 모델 카드)이 가리킬 대표 버전 번호. */
export const representativeVersionId = (model: { first_version_id: number }): number => model.first_version_id

/** 버전 번호 → 모델 상세 주소. */
export const modelHref = (versionId: number): string => modelEntryHref(modelEntryId(versionId))
/** 버전 번호 → 추론 작업대 주소. */
export const deployHref = (versionId: number): string => deployEntryHref(modelEntryId(versionId))

/** 버전 번호 → 학습 시작 주소. 1단계에서 그 모델 · 그 버전을 고른 채로 연다(0168). 인자 읽기는 lib/training/preselect.ts. */
export const trainHref = (versionId: number): string => `/training/start?model=${modelEntryId(versionId)}`

/** 화면 줄 번호(reg-N 이거나 견본 낱말) → 모델 상세 주소. 줄 번호를 이미 가진 부품이 쓴다. */
export const modelEntryHref = (entryId: string): string => `/models/${entryId}`
/** 화면 줄 번호(reg-N 이거나 견본 낱말) → 추론 작업대 주소. */
export const deployEntryHref = (entryId: string): string => `/models/${entryId}/deploy`
