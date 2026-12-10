// 학습 3 · 4 · 5단계(견본 길)의 값 고르기(카드 0301). React · DOM 없음.
//
// 원칙(사람 12-09 · 12-10): 화면 숫자 · 이름 · 진행 표시는 올린 파일에서 읽은 것, 모델 AAS 에서 읽은 것, 사람이 고른 것이거나
// 실제 결과가 없으면 「아직 없음」 이다. 이 길은 짝짓기 · 검증 · 전처리를 하지 않는다 — 그 일은 AI-ready data 서비스가 한다.
// 그래서 신뢰도 · 자동 매핑 · 검토 · 제외 · 전처리 뒤 값은 지어내지 않는다. 화면 요소(표 · 배지 · 칸)는 두고 값만 바꾼다.

import type { CsvPreview } from "@/lib/training/csv-summary"

export const NOT_YET = "아직 없음"
export const UNKNOWN = "모름"
export const NO_MODEL_INPUTS = "모델 입력 정의 아직 없음"
export const PICKED_WORD = "사람이 고름"
export const NO_REVIEW_RESULT = "검토 결과 아직 없음 — AI-ready data 서비스가 냅니다"
export const AFTER_DATASET_NOTE = "학습 데이터로 만든 뒤 나옵니다"
export const SOURCE_COLUMNS_NOTE = "올린 파일 머리줄의 열 수"
export const PREPROCESS_BADGE = "전처리 아직 없음"
export const PREPROCESS_SUBTEXT = "AI-ready data 서비스가 학습 데이터로 만들 때 전처리합니다"
export const PROGRESS_TITLE = "전처리는 아직 하지 않았습니다"
export const PROGRESS_NOTE = "진행률 아직 없음"
export const COLUMNS_READING = "파일을 읽는 중입니다"
export const NO_FILE_COLUMNS = "올린 파일이 없습니다"
export const TARGET_WORD = "맞히는 열"
export const TARGET_MEANING = "모델 입력이 아니라 학습 때 맞히는 값"

/** 3단계 한 줄 — 모델 입력 하나와, 사람이 그 입력에 고른 올린 파일의 열. */
export interface TrainingMappingRow {
  /** 줄 열쇠(입력 순번 — 이름이 겹쳐도 겹치지 않는다) */
  key: string
  /** 모델 입력 이름(모델 AAS 에서 읽음) */
  inputName: string
  /** 그 입력의 설명(모델 AAS 에서 읽음). 없으면 null */
  meaning: string | null
  /** 사람이 고른 올린 파일 열의 순번. 고르지 않았으면 null */
  columnIndex: number | null
  /** 학습 계약의 맞히는 열과 이름이 같은 줄(0305 · walk y). 모델 입력이 아니지만 학습 파일에서도 그 열을 골라야 하므로 줄은 남긴다 */
  target: boolean
}

/**
 * 모델 입력 정의 → 3단계 줄(고른 열 없음). 「—」 같은 빈 표시는 없음으로 본다.
 * target: 학습 계약의 맞히는 열 이름(0305). AAS 입력 칸에 맞히는 열도 적혀 있으면 그 줄을 맨 아래로 옮기고 표시한다(앞뒤 공백 무시 · 대소문자 그대로).
 * 계약이 없거나(견본 모델 · 읽는 중 · 못 읽음) 맞는 이름이 없으면 지금과 같다 — 줄을 지어내지 않는다.
 */
export function mappingRowsFromInputs(
  inputs: readonly { name: string; description?: string | null }[] | undefined | null,
  target?: string | null,
): TrainingMappingRow[] {
  const want = target?.trim() || null
  const rows = (inputs ?? []).map((input, index) => ({
    key: `input-${index}`,
    inputName: input.name,
    meaning: present(input.description),
    columnIndex: null,
    target: want !== null && input.name.trim() === want,
  }))
  return [...rows.filter((row) => !row.target), ...rows.filter((row) => row.target)]
}

function present(text: string | null | undefined): string | null {
  const t = text?.trim()
  return t && t !== "—" ? t : null
}

/** 고르기 목록 한 칸(순번이 값이다 — 머리줄 이름이 겹치거나 비어도 칸이 갈린다). */
export type ColumnOption = { index: number; label: string }

export type FileColumns = { ok: true; options: ColumnOption[] } | { ok: false; reason: string }

/** 올린 파일 머리줄 → 3단계 고르기 목록. 못 읽었으면 까닭. */
export function fileColumnOptions(file: { reading?: boolean; preview?: CsvPreview } | null): FileColumns {
  if (!file) return { ok: false, reason: NO_FILE_COLUMNS }
  if (file.reading) return { ok: false, reason: COLUMNS_READING }
  const preview = file.preview
  if (!preview) return { ok: false, reason: "올린 파일의 머리줄을 읽지 못했습니다" }
  if (!preview.ok) return { ok: false, reason: preview.reason }
  if (preview.columns.length === 0) return { ok: false, reason: "올린 파일에 머리줄이 없습니다" }
  return { ok: true, options: preview.columns.map((name, index) => ({ index, label: name.trim() === "" ? `(이름 없는 열 ${index + 1})` : name })) }
}

/** 한 줄의 상태 낱말. 자동 짝짓기는 없으므로 「사람이 고름」 아니면 「아직 없음」. */
export function rowStatusWord(row: TrainingMappingRow): string {
  return row.columnIndex === null ? NOT_YET : PICKED_WORD
}

export type SummaryCardValue = { value: string; suffix: string; description: string }

/** 5단계 「원본 컬럼」 칸 — 올린 파일 머리줄의 열 수. 모르면 「모름」 과 까닭. */
export function sourceColumnsCard(file: { columnCount: number | null; reading?: boolean; readNote?: string; preview?: CsvPreview } | null): SummaryCardValue {
  if (!file) return { value: UNKNOWN, suffix: "", description: NO_FILE_COLUMNS }
  if (file.reading) return { value: UNKNOWN, suffix: "", description: COLUMNS_READING }
  if (file.columnCount !== null) return { value: file.columnCount.toLocaleString("ko-KR"), suffix: "개", description: SOURCE_COLUMNS_NOTE }
  const why = file.readNote ?? (file.preview && !file.preview.ok ? file.preview.reason : "올린 파일에서 열 수를 읽지 못했습니다")
  return { value: UNKNOWN, suffix: "", description: why }
}

/** 5단계 「전처리 후 컬럼」 · 「제외된 컬럼」 칸 — 전처리 결과가 없으므로 「아직 없음」. */
export function notYetCard(): SummaryCardValue {
  return { value: NOT_YET, suffix: "", description: AFTER_DATASET_NOTE }
}
