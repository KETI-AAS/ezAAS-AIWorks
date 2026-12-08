// 시험 데이터 불러오기 옆에 보일 설명. 모델 id 별로 둔다. 서버 · 브라우저 모두 불러올 수 있다.
export const SAMPLE_NOTES: Record<string, string> = {
  "predictive-maintenance": "공개 데이터 AI4I 2020 20줄",
}

// 서버가 읽은 시험 데이터와 설명을 화면에 넘기는 모양.
// missing · wrongType 이 있으면 견본이 명세와 달라 rows 는 비어 있다.
// unavailable 이 있으면 불러올 견본 자체가 없다(까닭 글). 화면은 꺼진 단추와 까닭을 보인다.
export type SampleRows = {
  rows: Record<string, string>[]
  note: string
  // 견본 CSV 인가 묶음 기준 입력인가 — 엇갈림 알림 낱말을 가른다.
  origin: "sample" | "reference"
  // 묶음 기준 입력이 기준 답(reference/output.json)을 함께 가졌을 때만, rows 와 같은 순서 · 같은 길이(0255 「등록 때 기준 답과 같음」).
  expected?: unknown[]
  missing?: string[]
  wrongType?: string[]
  unavailable?: string
}

// 엇갈림 글의 낱말. 예시 자료 CSV 는 열, 모델에 딸린 예시 입력은 칸.
const MISMATCH_WORDS = {
  sample: { missing: "예시 자료의 열이 모델이 받는 입력과 다릅니다 — 없는 열", wrongType: "예시 자료의 값 형식이 모델이 받는 입력과 다릅니다 — 칸" },
  reference: { missing: "예시 입력의 칸이 모델이 받는 입력과 다릅니다 — 없는 칸", wrongType: "예시 입력의 값 형식이 모델이 받는 입력과 다릅니다 — 칸" },
} as const

// 견본이 명세와 다르다는 알림 글. 다르지 않으면 null.
// 예시 자료를 숨긴 판(showSamples 꺼짐)에서는 개발 견본 CSV(origin sample)와 비교한 글을 그리지 않는다 — 보이지 않는 예시와의 어긋남을 빨간 글로 알릴 까닭이 없다.
// 묶음 안 기준 입력(origin reference)은 그 모델의 진짜 자료라 숨김과 상관없이 그대로 보인다.
export function sampleMismatchText(rows: SampleRows, showSamples: boolean): string | null {
  if (rows.origin === "sample" && !showSamples) return null
  const words = MISMATCH_WORDS[rows.origin]
  if (rows.missing) return `${words.missing}: ${rows.missing.join(", ")}`
  if (rows.wrongType) return `${words.wrongType}: ${rows.wrongType.join(", ")}`
  return null
}
