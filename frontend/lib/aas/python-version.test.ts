// AAS 명판의 파이썬 버전 읽기. 못 보는 것: 엔진이 같은 값을 고르는지는 실측이 본다.
import { describe, expect, it } from "vitest"

import { aasPythonVersion, pythonVersionOf } from "@/lib/aas/python-version"

describe("AAS 의 파이썬 버전", () => {
  it("python 과 3.x 하나가 분명할 때만 값이 있다", () => {
    expect(["Python 3.9", "python3.12.4", "Python 3.9 (CPython)"].map(pythonVersionOf)).toEqual(["3.9", "3.12", "3.9"])
    expect(["3.9", "Python", "Java 17", "Python >=3.8", "Python 3.8+", "Python 3.8 ~ 3.12", "Python 3.9, 3.12", ""].map(pythonVersionOf)).toEqual(Array(8).fill(null))
  })

  it("명판 안 묶음 속의 언어 칸도 읽는다", () => {
    const sm = { submodelElements: [{ idShort: "Details", modelType: "SubmodelElementCollection", value: [{ idShort: "ProgrammingLanguage", modelType: "Property", value: "Python 3.12" }] }] }
    expect(aasPythonVersion(sm)).toBe("3.12")
    expect(aasPythonVersion({ submodelElements: [] })).toBeNull()
    expect(aasPythonVersion(null)).toBeNull()
  })
})
