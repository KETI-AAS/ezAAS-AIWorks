// 학습 5단계(견본 길 · 자동 전처리)의 숫자 · 미리보기 글(카드 0293). React · DOM 없음.
//
// 원칙(0290 사람 원칙을 이음): 화면 숫자 · 줄은 올린 파일에서 읽은 것이거나, 「학습 뒤에 나옴」 처럼 분명히 적힌 것뿐이다.
// 이 길은 실제로 전처리하지 않는다 — 전처리 뒤 행 수는 지어내지 않고, 미리보기는 올린 파일의 앞 행을 그대로 보인다.

import type { CsvPreview } from "@/lib/training/csv-summary"

export const AFTER_PREPROCESS_NOTE = "전처리 뒤 행 수는 학습 데이터로 만든 뒤에 나옵니다"
export const UNKNOWN_ROWS_NOTE = "올린 파일에서 행 수를 읽지 못했습니다"
export const NO_FILE_NOTE = "올린 파일이 없습니다"
export const APPLIED_LATER_NOTE = "전처리는 학습 데이터로 만들 때 적용됩니다"
export const DOWNLOAD_LATER_NOTE = "학습 데이터로 만든 뒤 받을 수 있습니다"
export const PREVIEW_DESCRIPTION =
  "올린 파일의 앞부분입니다. 전처리는 AI-ready data 서비스가 학습 데이터로 만들 때 적용합니다."

export type RowCountCard = { title: string; value: string; suffix: string; description: string }

/** 「원본 행 수」 칸. 모르면 숫자 대신 「모름」과 까닭. */
export function rowCountCard(sourceRowCount: number | null, preview: CsvPreview | null): RowCountCard {
  if (sourceRowCount !== null) {
    return { title: "원본 행 수", value: sourceRowCount.toLocaleString("ko-KR"), suffix: "행", description: AFTER_PREPROCESS_NOTE }
  }
  const why = preview === null ? NO_FILE_NOTE : preview.ok ? UNKNOWN_ROWS_NOTE : preview.reason
  return { title: "원본 행 수", value: "모름", suffix: "", description: why }
}

/** 미리보기 표 아래 한 줄. */
export function previewFooter(sourceRowCount: number | null, preview: CsvPreview | null): string {
  if (preview === null) return NO_FILE_NOTE
  if (!preview.ok) return preview.reason
  const shown = preview.rows.length
  if (shown === 0) return "올린 파일에 머리줄만 있고 데이터 행이 없습니다"
  if (sourceRowCount === null) return `올린 파일 앞 ${shown}행(전체 행 수 모름)`
  return `원본 ${sourceRowCount.toLocaleString("ko-KR")}행 중 앞 ${shown}행`
}
