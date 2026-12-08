// 올리는 순간의 어긋남(카드 0237 4-3 · 발견 53).
import { describe, expect, it } from "vitest"

import { aasExtensions, extensionNote, OTHER_MODEL, transformedNote } from "@/lib/register/bundle/upload-checks"
import { answerOutputsNote } from "@/lib/register/column-checks"

describe("올리는 순간의 어긋남", () => {
  it("AAS 의 파일 확장자 글을 엔진처럼 읽는다", () => {
    expect(aasExtensions("CatBoost binary (.cbm)")).toEqual([".cbm"])
    expect(aasExtensions("cbm")).toEqual([".cbm"])
    expect(aasExtensions("cbm, json")).toEqual([".cbm", ".json"])
    expect(aasExtensions("CatBoost binary")).toEqual([])
    expect(aasExtensions("")).toEqual([])
  })

  it("올린 파일 중 AAS 확장자가 하나도 없을 때만 알린다", () => {
    expect(extensionNote(["m.pkl"], ".cbm")).toBe(`${OTHER_MODEL}. AAS 의 파일 확장자는 .cbm 인데 올린 모델 파일은 .pkl 입니다`)
    expect(extensionNote(["model/prep.pkl", "model/m.CBM"], ".cbm")).toBeNull()
    expect(extensionNote(["m.pkl"], "")).toBeNull()
    expect(extensionNote([], ".cbm")).toBeNull()
  })

  it("전처리 뒤 이름(머리말 셋)만 잡는다 — 이름 속의 __ 는 아니다", () => {
    expect(transformedNote(["numeric__a", "categorical__b_x", "missingindicator_c", "d"])).toContain("numeric__a 외 2개) — 모델 입력 전 원래 열로 만든 기준 입력을 올려 주세요")
    expect(transformedNote(["numeric__a"], true)).toContain("원래 열로 된 데이터셋 파일을 올려 주세요")
    expect(transformedNote(["sensor__temp", "numeric", "my_numeric__x"])).toBeNull()
  })

  it("출력 이름이 기준 답 열에 하나도 없을 때만 「다른 모델」 문장, 일부만 다르면 지금 글", () => {
    expect(answerOutputsNote(["churn"], ["yield"])!.text).toBe(`${OTHER_MODEL}. 기준 답의 열은 churn, 적은 출력 이름은 yield 입니다`)
    expect(answerOutputsNote(["yield", "prob"], ["yield"])!.text).not.toContain(OTHER_MODEL)
    expect(answerOutputsNote(["churn"], [])!.text).not.toContain(OTHER_MODEL)
  })
})
