import { expect, test } from "vitest"

import type { Submodel } from "./aas-types"
import { classValuesPrefill } from "./ai-submodel"

const box = (idShort: string, value: unknown[]) => ({ modelType: "SubmodelElementCollection", idShort, value })
const label = (idShort: string, name: string) => box(idShort, [{ modelType: "Property", idShort: "ClassName", value: name }])
const data = (...labels: unknown[]) =>
  ({ idShort: "AIDataset", id: "d", submodelElements: [box("Labeled", [box("Classification", [box("Labels", labels)])])] }) as unknown as Submodel

test("분류 값 미리 채움: 클래스 이름을 읽고 「0:정상」 꼴은 앞 값, 같은 값은 한 번", () => {
  expect(classValuesPrefill(data(label("A", "0:정상"), label("B", "1:불량"), label("C", "1:불량")))).toEqual(["0", "1"])
  expect(classValuesPrefill(data(label("Normal", "Normal (정상)")))).toEqual(["Normal (정상)"])
})

test("견본 자리 · 자리 표시 글은 채우지 않고, 규칙에 안 맞는 값이 있으면 통째로 비운다", () => {
  expect(classValuesPrefill(data(label("ExampleLabel", "label_final"), label("B", "Null")))).toEqual([])
  expect(classValuesPrefill(data(label("A", "O"), label("B", "a;b")))).toEqual([])
  expect(classValuesPrefill(undefined)).toEqual([])
})
