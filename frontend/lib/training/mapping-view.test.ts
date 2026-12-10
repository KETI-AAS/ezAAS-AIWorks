import { describe, expect, it } from "vitest"

import * as trainingData from "@/lib/training-data"
import {
  AFTER_DATASET_NOTE,
  COLUMNS_READING,
  fileColumnOptions,
  mappingRowsFromInputs,
  NO_FILE_COLUMNS,
  NOT_YET,
  notYetCard,
  PICKED_WORD,
  rowStatusWord,
  SOURCE_COLUMNS_NOTE,
  sourceColumnsCard,
  UNKNOWN,
} from "./mapping-view"
import { REASON_XLSX } from "./csv-summary"

// 카드 0301 — 학습 3 · 4 · 5단계(견본 길)의 값은 올린 파일 · 모델 AAS · 사람이 고른 것이거나 「아직 없음」.
// 시험 자료의 열 이름은 지어낸 것뿐이다.
const okPreview = (columns: string[]) => ({ ok: true as const, columns, rows: [columns.map(() => "1")] })

describe("3단계 줄 — 모델 입력 정의(AAS)", () => {
  it("입력 정의마다 한 줄 · 고른 열 없음 · 열쇠는 순번이라 이름이 겹쳐도 갈린다", () => {
    const rows = mappingRowsFromInputs([
      { name: "in_speed", description: "속도" },
      { name: "in_speed", description: "—" },
      { name: "in_load" },
    ])
    expect(rows.map((r) => r.inputName)).toEqual(["in_speed", "in_speed", "in_load"])
    expect(new Set(rows.map((r) => r.key)).size).toBe(3)
    expect(rows.map((r) => r.columnIndex)).toEqual([null, null, null])
    // 「—」 · 빈 설명은 의미 없음(화면은 「아직 없음」)
    expect(rows.map((r) => r.meaning)).toEqual(["속도", null, null])
  })

  it("입력 정의가 없으면 줄 0(견본 줄로 채우지 않는다)", () => {
    expect(mappingRowsFromInputs(undefined)).toEqual([])
    expect(mappingRowsFromInputs([])).toEqual([])
  })

  it("상태는 사람이 고름 아니면 아직 없음 — 자동 매핑 · 검토 · 제외는 없다", () => {
    const [row] = mappingRowsFromInputs([{ name: "in_a" }])
    expect(rowStatusWord(row)).toBe(NOT_YET)
    expect(rowStatusWord({ ...row, columnIndex: 0 })).toBe(PICKED_WORD)
  })
})

describe("3단계 고르기 목록 — 올린 파일 머리줄", () => {
  it("머리줄 그대로 · 값은 순번 · 겹친 이름도 칸이 갈린다 · 빈 이름은 자리 표시", () => {
    const cols = fileColumnOptions({ preview: okPreview(["col_x", "col_y", "col_y", " "]) })
    expect(cols).toEqual({
      ok: true,
      options: [
        { index: 0, label: "col_x" },
        { index: 1, label: "col_y" },
        { index: 2, label: "col_y" },
        { index: 3, label: "(이름 없는 열 4)" },
      ],
    })
  })

  it("파일 없음 · 읽는 중 · XLSX · 미리보기 없음 · 머리줄 0 은 목록 대신 까닭", () => {
    expect(fileColumnOptions(null)).toEqual({ ok: false, reason: NO_FILE_COLUMNS })
    expect(fileColumnOptions({ reading: true, preview: okPreview(["col_x"]) })).toEqual({ ok: false, reason: COLUMNS_READING })
    expect(fileColumnOptions({ preview: { ok: false, reason: REASON_XLSX } })).toEqual({ ok: false, reason: REASON_XLSX })
    expect(fileColumnOptions({})).toMatchObject({ ok: false })
    expect(fileColumnOptions({ preview: okPreview([]) })).toMatchObject({ ok: false })
  })
})

describe("5단계 칸", () => {
  it("원본 컬럼 = 올린 파일 머리줄의 열 수", () => {
    expect(sourceColumnsCard({ columnCount: 1234 })).toEqual({ value: "1,234", suffix: "개", description: SOURCE_COLUMNS_NOTE })
  })

  it("열 수를 모르면 「모름」 과 까닭(파일 없음 · 읽는 중 · 읽기 실패)", () => {
    expect(sourceColumnsCard(null)).toEqual({ value: UNKNOWN, suffix: "", description: NO_FILE_COLUMNS })
    expect(sourceColumnsCard({ columnCount: 3, reading: true })).toEqual({ value: UNKNOWN, suffix: "", description: COLUMNS_READING })
    expect(sourceColumnsCard({ columnCount: null, readNote: REASON_XLSX })).toEqual({ value: UNKNOWN, suffix: "", description: REASON_XLSX })
    expect(sourceColumnsCard({ columnCount: null, preview: { ok: false, reason: REASON_XLSX } }).description).toBe(REASON_XLSX)
  })

  it("전처리 후 · 제외 칸은 아직 없음", () => {
    expect(notYetCard()).toEqual({ value: NOT_YET, suffix: "", description: AFTER_DATASET_NOTE })
  })
})

describe("견본 상수가 남지 않는다", () => {
  it("견본 짝짓기 · 견본 열 이름 · 꾸민 검토 경고 상수가 없다", () => {
    const names = Object.keys(trainingData)
    for (const gone of ["TRAINING_MAPPING_ROWS", "UPLOAD_PREVIEW_COLUMNS", "TRAINING_VALIDATION_RESULTS"]) {
      expect(names).not.toContain(gone)
    }
  })
})
