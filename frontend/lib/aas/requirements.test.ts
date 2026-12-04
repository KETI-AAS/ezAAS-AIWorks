import { expect, test } from "vitest"

import type { Submodel } from "./aas-types"
import { requirementsOf, submodelSections, withoutRequirements } from "./ai-submodel"

const plate = (value: string) =>
  ({
    idShort: "AIModelNameplate",
    id: "m",
    submodelElements: [
      {
        modelType: "SubmodelElementCollection",
        idShort: "Details",
        value: [
          { modelType: "File", idShort: "Requirements", value },
          { modelType: "Property", idShort: "ProgramLanguage", value: "Python" },
        ],
      },
    ],
  }) as unknown as Submodel

test("Requirements: 경로는 이름만(해시 머리 뺌) · 글은 그대로 · 비었거나 자리 표시 글이면 없음", () => {
  expect(requirementsOf(plate(`/aas_files/x/${"a".repeat(32)}_requirements.txt`))).toMatchObject({ kind: "path", name: "requirements.txt" })
  expect(requirementsOf(plate("requirements.txt"))).toMatchObject({ kind: "path", name: "requirements.txt" })
  expect(requirementsOf(plate("C:\\work\\env"))).toMatchObject({ kind: "path", name: "env" })
  expect(requirementsOf(plate("numpy==2.0"))).toEqual({ kind: "text", text: "numpy==2.0" })
  expect(requirementsOf(plate("Null"))).toEqual({ kind: "none" })
  expect(requirementsOf(plate(""))).toEqual({ kind: "none" })
})

test("Requirements 줄만 첨부 목록에서 빠지고 다른 줄은 남는다", () => {
  const rows = withoutRequirements(submodelSections(plate("requirements.txt"))).flatMap((s) => s.rows.map((r) => r.path))
  expect(rows).toEqual(["ProgramLanguage"])
})
