// 이 시험이 못 보는 것: 실제 엔진이 내는 몸통(끝 시험이 본다). 계약 문서의 예시와 화면 칸 목록만 맞댄다.
import { describe, expect, it } from "vitest"

import { readDeContract } from "../de/contract-doc"
import { GROUP_ORDER, REPORT_FIELDS } from "./report-fields"

// messages.test.ts 와 같은 방법: frontend/de-contract.ref 의 엔진 커밋 판 계약(lib/de/contract-doc.ts).
const HEADING = "### 학습 기록 전부 · 모델 파일"

function exampleBody(): Record<string, unknown> {
  const { text: raw, source: file } = readDeContract()
  const text = raw.replace(/\r\n/g, "\n")
  const at = text.indexOf(`\n${HEADING}`)
  if (at < 0) throw new Error(`계약 문서에 「${HEADING}」 소절이 없다: ${file}`)
  const rest = text.slice(at + 1)
  const next = rest.slice(HEADING.length).search(/\n#{2,3} /)
  const section = next < 0 ? rest : rest.slice(0, HEADING.length + next)
  const m = /```json\n([\s\S]*?)\n```/.exec(section)
  if (!m) throw new Error(`「${HEADING}」 소절에 json 블록이 없다`)
  return JSON.parse(m[1]) as Record<string, unknown>
}

describe("화면 칸 목록과 엔진 계약", () => {
  it("화면 칸 목록 = 엔진 계약 문서의 학습 기록 전부 예시 칸", () => {
    const doc = exampleBody()
    // 몸통 맨 위 열쇠도 묶음 일곱과 같아야 한다 — 엔진이 묶음을 더하면 화면이 모르는 채 숨는다.
    expect(Object.keys(doc).sort()).toEqual([...GROUP_ORDER].sort())
    let compared = 0
    for (const g of GROUP_ORDER) {
      const want = REPORT_FIELDS.filter((f) => f.group === g).map((f) => f.key).sort()
      let got: string[]
      if (g === "log") got = "log" in doc ? ["log"] : []
      else if (g === "events") {
        const first = Array.isArray(doc.events) ? doc.events[0] : null
        got = first && typeof first === "object" ? Object.keys(first).sort() : []
      } else {
        const obj = doc[g]
        got = obj && typeof obj === "object" ? Object.keys(obj).sort() : []
      }
      expect({ group: g, keys: got }).toEqual({ group: g, keys: want })
      compared += got.length
    }
    expect(compared).toBeGreaterThan(0)
  })
})
