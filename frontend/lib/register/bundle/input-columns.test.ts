import { describe, expect, it } from "vitest"
import { aasInputNames, columnChoices, defaultPick, pickHead, pickNotes } from "./input-columns"

// PCB 식각 학습 원본의 앞부분을 줄인 꼴: 날짜 글 칸(TRACKINTIME)과 AAS 에 없는 숫자 칸(LOT_NO)이 섞여 있다. 맞히는 열 A1523 은 이미 빠졌다.
const head = {
  ok: true as const,
  columns: ["TRACKINTIME", "CU", "H2SO4_2", "LOT_NO", "TEMPERATE"],
  rows: [
    ["2025-09-01 00:00", "9.37", "21.81", "17", "25.41"],
    ["2025-09-01 00:10", "9.40", "", "18", "25.38"],
  ],
  targetFound: true,
}

const nameplate = {
  submodels: [
    {
      idShort: "AIModelNameplate",
      submodelElements: [
        {
          idShort: "Inputs",
          modelType: "SubmodelElementCollection",
          value: [
            { idShort: "KindOfInput", modelType: "Property", value: "Tabular data" },
            { idShort: "Dimension1", value: [{ idShort: "Information", value: "CU: Copper-related process variable" }] },
            { idShort: "Dimension2", value: [{ idShort: "Information", value: [{ language: "en", text: "H2SO4_2: H2SO4" }] }] },
            { idShort: "Dimension3", value: [{ idShort: "Information", value: "TEMPERATE: temperature" }] },
            { idShort: "Dimension4", value: [{ idShort: "Information", value: "H2O2: peroxide" }] },
          ],
        },
      ],
    },
  ],
}

describe("aasInputNames", () => {
  it("명판 Inputs 의 Information 에서 콜론 앞을 이름으로 읽는다(다국어 글 포함)", () => {
    expect(aasInputNames(nameplate)).toEqual(["CU", "H2SO4_2", "TEMPERATE", "H2O2"])
  })
  it("InferenceInterface 의 name 항목도 읽는다", () => {
    const env = { submodels: [{ idShort: "InferenceInterface", submodelElements: [{ idShort: "Inputs", value: [{ value: [{ idShort: "name", value: "CU" }] }] }] }] }
    expect(aasInputNames(env)).toEqual(["CU"])
  })
  it("Inputs 가 없으면 빈 배열", () => {
    expect(aasInputNames({ submodels: [] })).toEqual([])
  })
})

describe("columnChoices · defaultPick", () => {
  const inputs = aasInputNames(nameplate)
  const choices = columnChoices(head, inputs)

  it("글 칸은 숫자가 아니고, 빈 값은 숫자로 본다", () => {
    expect(choices.find((c) => c.name === "TRACKINTIME")?.numeric).toBe(false)
    expect(choices.find((c) => c.name === "H2SO4_2")?.numeric).toBe(true)
  })

  it("처음 값은 AAS 에 있는 숫자 열(파일 순서)", () => {
    expect(defaultPick(choices)).toEqual(["CU", "H2SO4_2", "TEMPERATE"])
  })

  it("AAS 입력이 없으면 숫자 열 전부", () => {
    expect(defaultPick(columnChoices(head, []))).toEqual(["CU", "H2SO4_2", "LOT_NO", "TEMPERATE"])
  })

  it("AAS 와 어긋난 곳을 알린다", () => {
    expect(pickNotes(choices, ["CU", "LOT_NO"], inputs)).toEqual([
      "AAS 입력 중 파일에 없는 열: H2O2",
      "AAS 입력에 없는 열을 골랐습니다: LOT_NO",
    ])
  })
})

describe("pickHead", () => {
  it("고른 열만 파일 순서대로 남긴다", () => {
    const picked = pickHead(head, ["TEMPERATE", "CU"])
    expect(picked?.columns).toEqual(["CU", "TEMPERATE"])
    expect(picked?.rows[0]).toEqual(["9.37", "25.41"])
  })
  it("하나도 안 남으면 null", () => {
    expect(pickHead(head, [])).toBeNull()
  })
})
