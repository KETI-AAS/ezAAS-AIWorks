// 진짜 줄의 화면 번호. 모델 = reg-<첫 판 번호>(추론 화면 · 등록 목록과 같은 번호) · 데이터셋 = regd-<번호> · 짝 = regp-<짝 번호>.
// 견본 줄의 번호(car-exterior 같은 낱말)와 겹치지 않는다. 순수 함수.
const MODEL = /^reg-([1-9][0-9]{0,17})$/
const DATASET = /^regd-([1-9][0-9]{0,17})$/
const PAIR = /^regp-([1-9][0-9]{0,17})$/

export const modelEntryId = (firstVersionId: number) => `reg-${firstVersionId}`
export const datasetEntryId = (datasetId: number) => `regd-${datasetId}`
export const pairEntryId = (compositionId: number) => `regp-${compositionId}`

const take = (re: RegExp, id: string): number | null => {
  const m = re.exec(id)
  return m ? Number(m[1]) : null
}
export const catalogModelVersion = (id: string) => take(MODEL, id)
export const catalogDatasetId = (id: string) => take(DATASET, id)
export const catalogPairId = (id: string) => take(PAIR, id)

/** 진짜 줄(DB)의 번호인가. 아니면 견본 줄이다. */
export const isCatalogId = (id: string) => MODEL.test(id) || DATASET.test(id) || PAIR.test(id)
