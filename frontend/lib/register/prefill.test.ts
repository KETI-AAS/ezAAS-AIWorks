import { describe, expect, it } from "vitest"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import { aasPrefill, datasetNameFromFile, datasetNameGap, mayReplace, originWord, refill } from "@/lib/register/prefill"
import { FIELDS, readyOf, type StdField } from "@/lib/register/step2-fields"
import { limitGap } from "@/lib/register/step2-fields"

const aas = (value: string) => ({ value, source: SOURCE_WORDS.aas })

describe("미리 채우기(0256 감사 11 · 17)", () => {
  it("AAS 의 모델 개요 · 모델 키워드 · 데이터셋 키워드만, 비었거나 빈 자리 글이면 없음", () => {
    expect(aasPrefill({ modelSummary: " 불량 판정 모델 ", modelKeywords: "제조, 검사", datasetKeywords: "Null" })).toEqual({
      summary: aas("불량 판정 모델"),
      keywords: aas("제조, 검사"),
    })
    expect(aasPrefill({ modelSummary: "  ", modelKeywords: "NULL", datasetKeywords: undefined })).toEqual({})
  })

  it("데이터셋 이름은 파일 이름에서 확장자만 뗀다", () => {
    expect(datasetNameFromFile("bearing_2024.csv")).toBe("bearing_2024")
    expect(datasetNameFromFile("a.b.parquet")).toBe("a.b")
    expect(datasetNameFromFile("noext")).toBe("noext")
    expect(datasetNameFromFile(".csv")).toBe("")
  })

  it("사람이 고친 값은 덮지 않고, 비었거나 지난번 채운 값 그대로면 새 값(없으면 빈 글)으로", () => {
    const old = aas("옛 개요")
    expect(mayReplace("", undefined)).toBe(true)
    expect(refill("", undefined, aas("새"))).toBe("새")
    expect(refill("옛 개요", old, aas("새"))).toBe("새")
    expect(refill("옛 개요", old, undefined)).toBe("")
    expect(refill("사람이 적음", old, aas("새"))).toBe("사람이 적음")
    expect(refill("사람이 적음", undefined, undefined)).toBe("사람이 적음")
  })

  it("출처 줄: 비면 없음 · 채운 값 그대로면 그 출처 · 고치면 직접 입력", () => {
    expect(originWord("", aas("x"))).toBeNull()
    expect(originWord("x", aas("x"))).toBe(SOURCE_WORDS.aas)
    expect(originWord("x!", aas("x"))).toBe(SOURCE_WORDS.typed)
    expect(originWord("x", undefined)).toBe(SOURCE_WORDS.typed)
  })

  it("데이터셋 이름이 칸 · 물음 글이면 막고, 그 칸은 다음으로 못 간다", () => {
    for (const bad of ["데이터셋 소개", " 데이터셋  이름 ", "Title", "제목"]) expect(datasetNameGap(bad), bad).toMatch("칸 이름이라")
    for (const ok of ["", "베어링 진동 2024", "데이터셋 소개 자료"]) expect(datasetNameGap(ok), ok).toBeNull()
    const ds = FIELDS.find((f) => f.id === "dsTitle") as StdField
    expect(limitGap(ds, "데이터셋 소개")).toMatch("칸 이름이라")
    const model = { title: "m", author: "", version: "", summary: "s", framework: "", task: "", license: "공개", keywords: "k", assetType: "package", artifactReference: "", dependencyReference: "" } as const
    const filled = { inferA2: true, inferA3: true, inferA4: true, modelArtifact: true, zipFile: true, weightsFile: true, entryFile: true, refInputFile: true, refAnswerFile: true, datasetFile: true, pythonVersion: true }
    const dataset = (title: string) => ({ title, author: "", version: "", summary: "개요", detailType: "진동 데이터", keywords: "제조" })
    expect(readyOf({ model, dataset: dataset("데이터셋 소개"), filled }).D4).toBe(false)
    expect(readyOf({ model, dataset: dataset("베어링"), filled }).D4).toBe(true)
  })
})
