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
  missing?: string[]
  wrongType?: string[]
  unavailable?: string
}
