// CSV 머리에서 정답 열을 가려내고, 모델이 쓰지 않는 열 목록에서 뺀다(0192 설계 4-2-1). 순수 함수, React 없음.
import { findAnswerColumn } from "./answer-column"
import type { OutputField } from "./contract"

export type CsvColumnSplit = {
  // 정답 열 이름. 알아본 열이 없으면 null.
  answer: string | null
  // 정답 열을 뺀 「쓰지 않는 열」. 모델에도 보내지 않고 오차에도 쓰지 않는 열이다.
  ignored: string[]
}

export function splitCsvColumns(headers: string[], inputNames: string[], outputs: OutputField[], ignored: string[]): CsvColumnSplit {
  const answer = findAnswerColumn(headers, inputNames, outputs)
  return { answer, ignored: answer === null ? ignored : ignored.filter((c) => c !== answer) }
}

// 정답 열의 글을 CSV 줄 순서대로. 칸이 모자란 줄은 빈 글.
export function answerCells(headers: string[], rows: string[][], column: string): string[] {
  const at = headers.indexOf(column)
  return rows.map((r) => (at < 0 ? "" : (r[at] ?? "")))
}
