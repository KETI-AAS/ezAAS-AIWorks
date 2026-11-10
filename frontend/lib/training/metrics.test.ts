import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, it } from "vitest"

import { metricsFor } from "./metrics"

// 같은 PC 의 엔진 계약을 읽는다(messages.test.ts 와 같은 자리). 파일이 없으면 실패한다(건너뛰지 않는다).
// 못 보는 것: 엔진이 실제로 받는 지표 검사 코드. 그것은 끝 시험이 본다.
function contractPath(): string {
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: __dirname,
    encoding: "utf-8",
  }).trim()
  return path.resolve(common, "../../AAS-DeployEngine/repository/docs/DE-API-계약.md")
}

it("문제 종류별 지표 표가 엔진 계약 6장의 문장과 같다", () => {
  const doc = readFileSync(process.env.DE_CONTRACT_DOC ?? contractPath(), "utf-8")
  const line = doc.split("\n").find((l) => l.includes("지표는 문제 유형별이다"))
  expect(line).toBeDefined()
  const names = (s: string) => [...s.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1])
  const m = /이진(.*?), 다중(.*?), 회귀([^.]*?)(?:\.|$)/.exec(line as string)
  expect(m).not.toBeNull()
  expect(metricsFor("binary_classification")).toEqual(names(m![1]))
  expect(metricsFor("multiclass_classification")).toEqual(names(m![2]))
  expect(metricsFor("regression")).toEqual(names(m![3]))
  expect(metricsFor("clustering")).toEqual([])
})
