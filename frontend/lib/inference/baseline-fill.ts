// 추론 화면의 기준 입력 자동 채움(registry 0299). 순수 함수 — 서버 · 브라우저 모두 불러올 수 있다.
// 등록 묶음의 기준 입력(origin reference)일 때만 첫 줄로 입력 표를 채운다. 개발 견본 CSV(origin sample)는 예전처럼 단추로만 넣는다.
// 정답 열 등 계약 입력에 없는 칸은 reference-judge 가 이미 버렸다 — 여기서는 계약 입력 칸만 남긴다.
import type { InputField } from "./contract"
import { emptyRow, type TextRow } from "./row-text"
import type { SampleRows } from "./sample-notes"

/** 채울 수 있으면 입력 표에 넣을 줄(첫 줄 하나), 아니면 null. */
export function baselineFill(inputs: InputField[], s: SampleRows): TextRow[] | null {
  if (s.origin !== "reference") return null
  if (s.unavailable !== undefined || s.missing !== undefined || s.wrongType !== undefined) return null
  const first = s.rows[0]
  if (!first) return null
  const row = emptyRow(inputs)
  for (const f of inputs) if (first[f.name] !== undefined) row[f.name] = first[f.name]
  return [row]
}

/** 사람이 아직 손대지 않은 입력 표인가(처음의 빈 줄 하나). 자동 채움은 이때만 한다 — 먼저 친 값을 덮지 않는다. */
export const isUntouched = (rows: TextRow[]): boolean => rows.length === 1 && Object.values(rows[0]).every((v) => v === "")

/**
 * 서버 컴포넌트가 넘긴 기준 입력(sampleRows)을 기다렸다가 onRows 를 부른다. 실패는 삼킨다(까닭은 입력 카드의 기준 입력 자리가 보인다).
 * 서버가 넘긴 프로미스는 클라이언트에서 React 의 thenable 이라 then() 이 새 프로미스를 돌려주지 않는다 — then().catch() 를
 * 바로 이으면 「Cannot read properties of undefined (reading 'catch')」 로 추론 화면 전체가 깨졌다(3400 a293d36, 12-10).
 * Promise.resolve 로 진짜 프로미스로 감싼 뒤에 잇는다. onRows 가 던져도 삼킨다(감싼 프로미스라 .catch 가 안전하다).
 */
export function whenSampleRows<T>(rows: PromiseLike<T>, onRows: (s: T) => void): Promise<void> {
  return Promise.resolve(rows)
    .then((s) => {
      onRows(s)
    })
    .catch(() => {})
}

/** 작은 표의 머리 글 한 줄. 학습으로 생긴 뒤 판이 출발 판의 것을 받았으면 그 판을 밝힌다. */
export function baselineCaption(s: SampleRows): string {
  const from = s.readFrom !== undefined ? ` · 출발 버전 ${s.readFrom} 의 것` : ""
  return `${s.note}${from} — 입력 표에 채웠습니다`
}
