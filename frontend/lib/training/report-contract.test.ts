// 이 시험이 못 보는 것: 실제 엔진이 내는 몸통(끝 시험이 본다). 계약 문서의 예시와 화면 칸 목록만 맞댄다.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { GROUP_ORDER, REPORT_FIELDS } from "./report-fields"

// messages.test.ts 와 같은 방법: DE_CONTRACT_DOC, 없으면 git 공통 폴더 기준 DE 리포의 계약.
function contractPath(): string {
  if (process.env.DE_CONTRACT_DOC) return process.env.DE_CONTRACT_DOC
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: __dirname,
    encoding: "utf-8",
  }).trim()
  return path.resolve(common, "../../AAS-DeployEngine/repository/docs/DE-API-계약.md")
}

const HEADING = "### 학습 기록 전부 · 모델 파일"

function exampleBody(): Record<string, unknown> {
  const file = contractPath()
  if (!existsSync(file)) throw new Error(`엔진 계약 문서가 없다: ${file}`)
  const text = readFileSync(file, "utf-8").replace(/\r\n/g, "\n")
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
