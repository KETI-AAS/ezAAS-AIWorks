/** 상세 · AAS 수정 페이지의 브라우저 탭 제목. 있으면 「이름 · 끝말」, 없으면 「찾을 수 없음 (Not Found) · 끝말」. */
export const NOT_FOUND = "찾을 수 없음 (Not Found)"

const SUFFIX = {
  model: "Model",
  dataset: "Dataset",
  pair: "AI Asset Pair",
  "model-aas": "AAS 모델 수정",
  "dataset-aas": "AAS 데이터셋 수정",
} as const

export function entryTitle(kind: keyof typeof SUFFIX, name: string | null): string {
  return `${name ?? NOT_FOUND} · ${SUFFIX[kind]}`
}
