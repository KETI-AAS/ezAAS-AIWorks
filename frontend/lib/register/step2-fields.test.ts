// 등록 2 단계 칸 정의 목록 검사(카드 0225 · C2): 목록 자체가 맞는지, 칸 하나를 끄거나 옮기면 판정 · 요청 · 등록 문이 목록을 따라가는지.
// 지금 판정이 한 글자도 안 바뀌었다는 것은 step2-ready.test.ts(C1 에서 옛 식으로 먼저 고정한 시험)가 같은 입력으로 지킨다.
import { afterEach, describe, expect, it, vi } from "vitest"

import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import { aasDatasetName } from "@/lib/register/aas-dataset-name"
import { registerModel } from "@/lib/register/client"
import { modelCardHeaders } from "@/lib/register/model-card"
import { registerGate, toRegisterInput } from "@/lib/register/old-flow"
import { QUESTIONS, inferenceFieldOk } from "@/lib/register/question-flow"
import { datasetCardBody } from "@/lib/register/dataset-card"
import { FIELD_TEXT, answerLine, type AnswerValues } from "@/lib/register/question-text"
import { REQUEST_SLOTS, SLOT_FORWARD_HEADERS, slotHeaders } from "@/lib/register/request-slots"
import { FIELDS, datasetCardValues, enabledFieldIds, fieldsForAas, fieldsOf, readyOf, requestHeadersOf, slotValues, stdFieldOk, type FieldDef, type FieldValues, type StdField } from "@/lib/register/step2-fields"

const model: ModelForm = {
  title: "베어링 모델", author: "", version: "v1.0", summary: "개요", framework: "", task: "Regression", license: "공개",
  keywords: "제조, 센서", assetType: "package", artifactReference: "", dependencyReference: "",
}
const dataset: DatasetForm = { title: "베어링 진동", author: "", version: "v1.0", summary: "개요", detailType: "진동 데이터", keywords: "제조" }
const filled = { inferA2: true, inferA3: true, inferA4: true, modelArtifact: true, zipFile: true, weightsFile: true, entryFile: true, refInputFile: true, refAnswerFile: true, datasetFile: true, pythonVersion: true }
const values = (patch: Partial<FieldValues> = {}): FieldValues => ({ model, dataset, filled, ...patch })
const without = (...ids: string[]): FieldDef[] => FIELDS.map((f) => (ids.includes(f.id) ? { ...f, enabled: false } : f))
const answers: AnswerValues = {
  aasName: "", modality: "", outputTarget: "", outputNames: "", problem: "", classValues: "", modelFileName: "", pythonVersion: "3.12", title: "베어링 모델",
  modelVisibility: "비공개", modelKeywords: "제조, 센서", datasetFileName: "", datasetDetailType: "진동 데이터", datasetTitle: "베어링 진동",
}
const manyWords = Array.from({ length: 11 }, (_, i) => `k${i}`).join(", ")

afterEach(() => vi.unstubAllGlobals())

describe("칸 정의 목록", () => {
  it("칸 이름표가 겹치지 않고, 칸이 있는 물음은 물음 목록에 있으며, 꺼진 물음(대조 D3)에는 칸이 없다", () => {
    const ids = FIELDS.map((f) => f.id)
    expect(new Set(ids).size).toBe(ids.length)
    const questions = new Map(QUESTIONS.map((q) => [q.id as string, q]))
    for (const f of FIELDS) expect(questions.get(f.question)?.enabled, `${f.id} → ${f.question}`).toBe(true)
  })

  it("글 · 긴 글 · 고르기 · 키워드 칸은 칸 글이 있고(상한 칸은 상한 줄도), 칸 글에 목록에 없는 칸은 없다", () => {
    for (const f of FIELDS) {
      if (f.kind === "custom") continue
      expect(FIELD_TEXT[f.id]?.label, `${f.id} 의 칸 글`).toBeTruthy()
      if (f.limit) expect(FIELD_TEXT[f.id]?.rule, `${f.id} 의 상한 줄`).toBeTruthy()
    }
    for (const id of Object.keys(FIELD_TEXT)) expect(FIELDS.some((f) => f.id === id), `칸 글 ${id}`).toBe(true)
  })

  it("끌 수 없는 뼈대 칸(core)은 켜져 있고 필수이며, 필수인 custom 칸은 채움을 어디서 읽는지(filledBy)를 가진다", () => {
    for (const f of FIELDS.filter((x) => x.core)) expect([f.id, f.enabled, f.required]).toEqual([f.id, true, true])
    for (const f of FIELDS) if (f.kind === "custom" && f.required) expect(f.filledBy, f.id).toBeTruthy()
  })

  it("태스크 칸은 묻지 않는 칸(derived)이다 — 그리지도 채움을 따지지도 않고 뼈대로 남으며, 데이터셋 태스크 요청 자리는 없다(0256)", () => {
    const task = FIELDS.find((f) => f.id === "task")
    expect(task).toMatchObject({ derived: true, core: true, enabled: true })
    expect(task).not.toHaveProperty("request")
    expect(fieldsOf("M3").map((f) => f.id)).toEqual(["title", "baseModel"])
    expect(readyOf(values({ model: { ...model, task: "" } })).M3).toBe(true)
    expect(slotValues({ model, dataset })).not.toHaveProperty("datasetTask")
    expect(answerLine("M3", { ...answers, title: "베어링 모델" })).toBe("베어링 모델")
  })

  it("파이썬 판은 넘길 수 없다 — AAS 가 주었거나 사람이 골랐을 때만 찬다", () => {
    const py = FIELDS.find((f) => f.id === "pyVer")
    expect(py).toMatchObject({ kind: "custom", filledBy: "pythonVersion", required: true, core: true })
    expect(readyOf(values({ filled: { ...filled, pythonVersion: false } })).M2).toBe(false)
    expect(readyOf(values()).M2).toBe(true)
  })

  it("서버로 가는 칸의 요청 자리는 표에 있고 한 자리를 한 칸만 쓰며, 그 머리글이 중계 목록에 있다", () => {
    const slots = FIELDS.flatMap((f) => (f.request ? [f.request] : []))
    expect(new Set(slots).size).toBe(slots.length)
    for (const slot of slots) expect(SLOT_FORWARD_HEADERS, slot).toContain(REQUEST_SLOTS[slot].header.toLowerCase())
    expect(requestHeadersOf().map((h) => h.toLowerCase()).sort()).toEqual([...SLOT_FORWARD_HEADERS].sort())
  })
})

describe("칸 하나를 목록 한 줄로 끄고 옮기기", () => {
  it("키워드 칸을 끄면 그 물음의 그림 · 판정에서 빠진다(비어 있거나 상한을 넘어도 막지 않는다) — 다른 물음은 그대로", () => {
    const off = without("keywords")
    expect(fieldsOf("M4", off).map((f) => f.id)).toEqual(["summary"])
    const v = values({ model: { ...model, keywords: manyWords } })
    expect(readyOf(v).M4).toBe(false)
    expect(readyOf(v, off).M4).toBe(true)
    expect(readyOf(v, off).D4).toBe(true)
  })

  it("끈 칸은 서버로 가지 않는다 — 요청 자리 값 · 요청 머리글 · 등록 문의 상한 검사에서 모두 빠진다", async () => {
    const off = without("keywords")
    expect(Object.keys(slotValues({ model, dataset }, off))).not.toContain("modelKeywords")
    expect(Object.keys(slotValues({ model, dataset }))).toContain("modelKeywords")
    const calls: Record<string, string>[] = []
    vi.stubGlobal("fetch", async (_url: string, init: { headers: Record<string, string> }) => {
      calls.push(init.headers)
      return new Response("{}", { status: 201 })
    })
    const base = { hubInstanceKey: "501", title: "이름", task: "Regression", pythonVersion: "", bundle: new File(["x"], "m.zip"), inferenceFields: {} as never }
    await registerModel(toRegisterInput({ ...base, slots: slotValues({ model, dataset }) }))
    await registerModel(toRegisterInput({ ...base, slots: slotValues({ model, dataset }, off) }))
    expect(calls[0]).toHaveProperty("X-Model-Keywords")
    expect(calls[1]).not.toHaveProperty("X-Model-Keywords")
    expect(calls[1]).toHaveProperty("X-Model-Summary")
    const gate = {
      source: "hub" as const, hubKey: "501", assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", title: "이름", task: "Regression",
      inference: { modality: "tabular", outputTarget: "y", outputNames: ["y"], problem: "regression", classValues: [] }, summary: "개요", keywords: manyWords, datasetFileName: "d.csv",
    }
    expect(registerGate({ ...gate }).ok).toBe(false)
    expect(registerGate({ ...gate, fields: enabledFieldIds(off) })).toEqual({ ok: true })
  })

  it("요청 자리 값에서 나온 머리글은 모델 카드 머리글(modelCardHeaders)과 같고, 데이터셋 칸 셋은 퍼센트 인코딩이다", () => {
    const card = { summary: " 개요 \r\n둘째 줄 ", keywords: "제조, 센서, 제조", visibility: "비공개" }
    const h = slotHeaders(slotValues({ model: { ...model, ...{ summary: card.summary, keywords: card.keywords, license: card.visibility } }, dataset }))
    expect(h).toMatchObject(modelCardHeaders(card))
    expect(decodeURIComponent(h["X-Dataset-Title"])).toBe("베어링 진동")
    expect(decodeURIComponent(h["X-Dataset-Detail-Type"])).toBe("진동 데이터")
    expect(h).not.toHaveProperty("X-Dataset-Task")
  })

  it("칸을 다른 물음으로 옮기면(question 한 줄) 그 물음에서 그려지고 채움 판정도 따라간다", () => {
    const moved = FIELDS.map((f) => (f.id === "summary" ? { ...f, question: "M3" as const } : f))
    expect(fieldsOf("M3", moved).map((f) => f.id)).toEqual(["title", "baseModel", "summary"])
    expect(fieldsOf("M4", moved).map((f) => f.id)).toEqual(["keywords"])
    const v = values({ model: { ...model, summary: "" } })
    expect(readyOf(v, moved).M3).toBe(false)
    expect(readyOf(v, moved).M4).toBe(true)
    expect(readyOf(v).M4).toBe(false)
  })

  it("끈 데이터셋 칸은 등록 뒤 저장 몸통에서 빠지고, 셋 다 끄면 저장 요청 자체가 없다(몸통 null)", () => {
    const ds = { ...dataset, summary: "데이터 개요", keywords: "제조, 센서" }
    const v = { model: { ...model, license: "비공개" }, dataset: ds } // 공개 범위는 모델 · 데이터셋이 같이 쓰는 한 칸
    expect(datasetCardBody(datasetCardValues(v))).toEqual({ summary: "데이터 개요", keywords: ["제조", "센서"], visibility: "private" })
    expect(datasetCardBody(datasetCardValues(v, without("license")))).toEqual({ summary: "데이터 개요", keywords: ["제조", "센서"] })
    expect(datasetCardBody(datasetCardValues(v, without("dsKeywords")))).toEqual({ summary: "데이터 개요", visibility: "private" })
    expect(datasetCardBody(datasetCardValues(v, without("dsSummary", "dsKeywords", "license")))).toBeNull()
    // 모델 쪽 같은 이름 칸(개요 · 키워드)은 저장 몸통에 섞이지 않는다
    expect(datasetCardBody(datasetCardValues({ model: { ...model, summary: "모델 개요" }, dataset: { ...ds, summary: "" } }))?.summary).toBeUndefined()
  })

  it("답한 줄 글은 끈 칸의 값을 싣지 않는다(꺼지지 않은 칸은 그대로)", () => {
    const a: AnswerValues = {
      aasName: "", modality: "", outputTarget: "", outputNames: "", problem: "", classValues: "", modelFileName: "", pythonVersion: "3.12", title: "베어링 모델",
      modelVisibility: "비공개", modelKeywords: "제조, 센서", datasetFileName: "", datasetDetailType: "진동 데이터", datasetTitle: "베어링 진동",
    }
    expect(answerLine("M4", a)).toBe("키워드 2개")
    expect(answerLine("M4", a, without("keywords"))).toBe("—")
    expect(answerLine("D4", a, without("dsTitle", "dsSummary"))).toBe("—")
    expect(answerLine("M3", a, without("task"))).toBe("베어링 모델")
    expect(answerLine("M2", a, without("pyVer"))).toBe("—")
    expect(answerLine("D2", a, without("dsDetailType"))).toBe("—")
    expect(answerLine("D4", a, without("dsTitle"))).toBe("개요 · 키워드")
    expect(answerLine("D4", a)).toBe("베어링 진동")
    expect(answerLine("P1", a)).toBe("비공개")
    expect(answerLine("P1", a, without("license"))).toBe("—")
  })

  it("칸 순서는 목록 줄 순서이고, 같은 row 이름이 이어진 칸은 두 열 한 줄 후보다", () => {
    expect(fieldsOf("D4").map((f) => f.id)).toEqual(["dsTitle", "dsSummary", "dsKeywords"])
    expect(fieldsOf("P1").map((f) => f.id)).toEqual(["license"])
    expect(fieldsOf("D2").map((f) => f.id)).toEqual(["dsCategory", "dsDetailType", "dsFileRead"])
  })
})

describe("AAS 가 데이터셋 이름을 주면 제목을 묻지 않는다(0242)", () => {
  const name = (value: string, idShort = "Name") => ({ idShort, modelType: "Property", value })

  it("이름은 맨 위 idShort Name 인 Property 에서만 읽고(안쪽은 파일 항목 이름), 없거나 빈 값 · 빈 자리 글이면 없음이다(서비스와 같은 규칙)", () => {
    expect(aasDatasetName({ submodelElements: [name(" PCB 검사 ")] })).toBe("PCB 검사")
    const nested = { idShort: "MetaData", modelType: "SubmodelElementCollection", value: [name("train_2024.csv")] }
    expect(aasDatasetName({ submodelElements: [nested] })).toBeNull()
    expect(aasDatasetName({ submodelElements: [nested, name("바깥 이름")] })).toBe("바깥 이름")
    for (const none of [undefined, {}, { submodelElements: [name("  ")] }, { submodelElements: [name("Null")] }, { submodelElements: [name("e2e", "DatasetName")] }]) {
      expect(aasDatasetName(none), JSON.stringify(none)).toBeNull()
    }
  })

  it("이름이 있으면 제목 칸이 그림 · 판정 · 요청 머리글 · 답한 줄에서 빠지고, 없으면 그대로 필수다", () => {
    const named = fieldsForAas("PCB 검사")
    expect(fieldsOf("D4", named).map((f) => f.id)).toEqual(["dsSummary", "dsKeywords"])
    const untitled = values({ dataset: { ...dataset, title: "" } })
    expect(readyOf(untitled, named).D4).toBe(true)
    expect(readyOf(untitled, fieldsForAas(null)).D4).toBe(false)
    expect(slotValues({ model, dataset }, named)).not.toHaveProperty("datasetTitle")
    expect(slotValues({ model, dataset }, fieldsForAas(null))).toHaveProperty("datasetTitle", "베어링 진동")
  })
})

it("글 칸 확인 표시의 판정: 필수 빈 칸 · 상한 넘김은 통과가 아니다(0253)", () => {
  const summary = FIELDS.find((f) => f.id === "dsSummary") as StdField
  expect(stdFieldOk(summary, "  ")).toBe(false)
  expect(stdFieldOk(summary, "요약")).toBe(true)
  expect(stdFieldOk(summary, "가".repeat(100_000))).toBe(false)
})

it("추론 칸 확인 표시: 칸마다 따로 가른다(0253)", () => {
  const f = { modality: "tabular", outputTarget: "", outputNames: ["label"], problem: "classification", classValues: ["O"] }
  expect(inferenceFieldOk("outputTarget", f)).toBe(false)
  expect(inferenceFieldOk("outputNames", f)).toBe(true)
  expect(inferenceFieldOk("classValues", f)).toBe(false)
  expect(inferenceFieldOk("classValues", { ...f, classValues: ["O", "P"] })).toBe(true)
})
