// 등록 2 단계 「물음마다 채워졌나」 판정을 고정한다(카드 0225 · C1). register-workflow 에 있던 식을 그대로 꺼낸 것이 이 시험을 통과하고,
// 칸 목록(step2-fields)으로 바꾼 뒤에도 같은 시험을 통과해야 한다 — 물음마다 칸이 비었을 때 · 상한을 넘었을 때를 본다.
import { describe, expect, it } from "vitest"

import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import { QUESTIONS, type QuestionId } from "@/lib/register/question-flow"
import { step2Ready, type ReadyValues } from "@/lib/register/step2-ready"

const model: ModelForm = {
  title: "베어링 모델", author: "", version: "v1.0", summary: "개요", framework: "", task: "Regression", license: "공개",
  keywords: "제조, 센서", assetType: "package", artifactReference: "", dependencyReference: "",
}
const dataset: DatasetForm = {
  title: "베어링 진동", author: "", version: "v1.0", summary: "개요", detailType: "진동 데이터", keywords: "제조",
}
const bundle = { zipFile: true, weightsFile: true, entryFile: true, refInputFile: true, refAnswerFile: true }
const full: ReadyValues = { model, dataset, bundle, modelArtifactReady: true, datasetFileOk: true, pythonVersionOk: true, inference: { A2: true, A3: true, A4: true } }
const IDS = QUESTIONS.map((q) => q.id)
const only = (r: Record<QuestionId, boolean>, falseIds: QuestionId[]) => IDS.filter((id) => !r[id]).sort().join() === [...falseIds].sort().join()
const withModel = (patch: Partial<ModelForm>): ReadyValues => ({ ...full, model: { ...model, ...patch } })
const withDataset = (patch: Partial<DatasetForm>): ReadyValues => ({ ...full, dataset: { ...dataset, ...patch } })
const over = (n: number) => "가".repeat(n)

describe("2 단계 물음별 채움 판정(고정)", () => {
  it("다 찼으면 열두 물음(대조 D3 포함)이 모두 채워진 것이다", () => {
    expect(only(step2Ready(full), [])).toBe(true)
  })

  it("AAS 묶음: A1 은 늘 채움 · A2 ~ A4 는 추론 판정을 그대로 따른다", () => {
    const r = step2Ready({ ...full, inference: { A2: false, A3: false, A4: false } })
    expect(r.A1).toBe(true)
    expect([r.A2, r.A3, r.A4]).toEqual([false, false, false])
    expect(only(step2Ready({ ...full, inference: { A2: true, A3: false, A4: true } }), ["A3"])).toBe(true)
  })

  it("M1 은 모델 파일(참조) 판정만 따르고 M2(파이썬 판)는 AAS 가 주었거나 사람이 골랐을 때만 채움이다", () => {
    expect(only(step2Ready({ ...full, modelArtifactReady: false }), ["M1"])).toBe(true)
    expect(step2Ready(withModel({ assetType: "weights", artifactReference: "" })).M2).toBe(true)
    expect(only(step2Ready({ ...full, pythonVersionOk: false }), ["M2"])).toBe(true)
  })

  it("MZ ~ MO 는 파일 물음 판정을 하나씩 따른다(라이브러리 목록 MR 은 늘 채움)", () => {
    const keys = [["zipFile", "MZ"], ["weightsFile", "MF"], ["entryFile", "ME"], ["refInputFile", "MI"], ["refAnswerFile", "MO"]] as const
    for (const [key, id] of keys) expect(only(step2Ready({ ...full, bundle: { ...bundle, [key]: false } }), [id]), id).toBe(true)
  })

  it("M3: 제목이 비었거나 공백뿐이면 못 간다 — 태스크는 묻지 않는 칸이라 비어도 판정에 들지 않는다(0256)", () => {
    expect(only(step2Ready(withModel({ title: "" })), ["M3"])).toBe(true)
    expect(only(step2Ready(withModel({ title: "   " })), ["M3"])).toBe(true)
    expect(step2Ready(withModel({ task: "" })).M3).toBe(true)
  })

  it("M4: 개요 · 키워드가 비면 못 가고, 개요 500자 · 키워드 10개 · 하나 30자 상한을 넘어도 못 간다", () => {
    for (const patch of [{ summary: "  " }, { keywords: "" }, { keywords: "   " }]) expect(only(step2Ready(withModel(patch)), ["M4"]), JSON.stringify(patch)).toBe(true)
    // 옛 식의 그대로: 쉼표뿐인 키워드(" , ")는 글자가 남아 「빈 칸」 으로 안 본다(서비스로 가는 키워드 목록은 비지만 다음 물음으로는 간다)
    expect(step2Ready(withModel({ keywords: " , " })).M4).toBe(true)
    expect(step2Ready(withModel({ summary: over(500) })).M4).toBe(true)
    expect(only(step2Ready(withModel({ summary: over(501) })), ["M4"])).toBe(true)
    expect(step2Ready(withModel({ keywords: Array.from({ length: 10 }, (_, i) => `k${i}`).join(", ") })).M4).toBe(true)
    expect(only(step2Ready(withModel({ keywords: Array.from({ length: 11 }, (_, i) => `k${i}`).join(", ") })), ["M4"])).toBe(true)
    expect(only(step2Ready(withModel({ keywords: over(31) })), ["M4"])).toBe(true)
  })

  it("D1 은 데이터셋 파일 판정만 따른다", () => {
    expect(only(step2Ready({ ...full, datasetFileOk: false }), ["D1"])).toBe(true)
  })

  it("D2 는 세부 유형이 비면 못 간다", () => {
    expect(only(step2Ready(withDataset({ detailType: "" })), ["D2"])).toBe(true)
  })

  it("D4: 제목 · 개요 · 키워드 중 하나라도 비면 못 간다 · P1: 공개 범위가 비면 못 간다", () => {
    for (const patch of [{ title: " " }, { summary: "" }, { keywords: "" }]) expect(only(step2Ready(withDataset(patch)), ["D4"]), JSON.stringify(patch)).toBe(true)
    expect(only(step2Ready(withModel({ license: "" })), ["P1"])).toBe(true) // 공개 범위는 맨 끝 따로 한 물음(AI 페어 전체 · 모델 · 데이터셋 한 값)
  })

  it("D4: 개요 · 키워드가 저장 상한을 넘으면 못 간다", () => {
    expect(only(step2Ready(withDataset({ summary: over(501) })), ["D4"])).toBe(true)
    expect(only(step2Ready(withDataset({ keywords: Array.from({ length: 11 }, (_, i) => `k${i}`).join(", ") })), ["D4"])).toBe(true)
  })

  it("한 물음의 칸이 비어도 다른 물음의 판정은 안 바뀐다(모델 칸을 다 비워도 데이터셋 물음은 그대로)", () => {
    const r = step2Ready({ ...full, model: { ...model, title: "", task: "", summary: "", keywords: "" } })
    expect(only(r, ["M3", "M4"])).toBe(true)
  })
})
