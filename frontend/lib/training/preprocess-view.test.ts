// 카드 0293 — 학습 5단계의 행 수 칸 · 미리보기 아래 줄이 지어낸 숫자를 내지 않는지. 자료는 지어낸 값.
import { describe, expect, it } from "vitest"

import { REASON_XLSX, type CsvPreview } from "./csv-summary"
import { AFTER_PREPROCESS_NOTE, NO_FILE_NOTE, UNKNOWN_ROWS_NOTE, previewFooter, rowCountCard } from "./preprocess-view"

const five: CsvPreview = { ok: true, columns: ["c1"], rows: [["1"], ["2"], ["3"], ["4"], ["5"]] }
const xlsx: CsvPreview = { ok: false, reason: REASON_XLSX }

describe("원본 행 수 칸", () => {
  it("파일에서 읽은 값 그대로(줄이지 않음)", () => {
    expect(rowCountCard(8265, five)).toEqual({ title: "원본 행 수", value: "8,265", suffix: "행", description: AFTER_PREPROCESS_NOTE })
  })
  it("모르면 「모름」 + 까닭", () => {
    expect(rowCountCard(null, xlsx)).toEqual({ title: "원본 행 수", value: "모름", suffix: "", description: REASON_XLSX })
    expect(rowCountCard(null, null).description).toBe(NO_FILE_NOTE)
    expect(rowCountCard(null, five).description).toBe(UNKNOWN_ROWS_NOTE)
  })
})

describe("미리보기 아래 줄", () => {
  it("원본 n행 중 앞 k행", () => expect(previewFooter(8265, five)).toBe("원본 8,265행 중 앞 5행"))
  it("행 수 모름", () => expect(previewFooter(null, five)).toBe("올린 파일 앞 5행(전체 행 수 모름)"))
  it("읽지 못함 · 파일 없음 · 머리줄만", () => {
    expect(previewFooter(null, xlsx)).toBe(REASON_XLSX)
    expect(previewFooter(null, null)).toBe(NO_FILE_NOTE)
    expect(previewFooter(0, { ok: true, columns: ["c1"], rows: [] })).toBe("올린 파일에 머리줄만 있고 데이터 행이 없습니다")
  })
  it("어떤 경우에도 「모름 중」 꼴의 글이 없다", () => {
    for (const [n, p] of [[null, five], [null, xlsx], [null, null], [3, five]] as const) {
      expect(previewFooter(n, p)).not.toMatch(/모름 중/)
    }
  })
})
