import { describe, expect, it } from "vitest"

import type { Submodel, SubmodelElement } from "@/lib/aas/aas-types"
import { exactSubmodelMatch } from "@/lib/aas/ai-submodel"
import { analyzeAas, type AssetKind } from "@/lib/aas/extract-metadata"
import { FOUND_TEXT, foundWhere } from "@/lib/register/found-where"
import { NOTE_TEXT } from "@/lib/register/question-text"
import type { DatasetForm, ModelForm } from "@/components/register/step2/form-options"
import { activeFor } from "@/lib/register/question-flow"
import { FIELD_LABEL } from "@/lib/register/question-text"
import { countedFields, FIELDS, fieldsForAas, fieldStatesOf, readyOf } from "@/lib/register/step2-fields"
import type { InferenceCheck } from "@/lib/aas/ai-submodel"
import { inferenceReady } from "@/lib/register/question-flow"
import { tallyLabel } from "@/lib/register/question-text"

// 가짜로 본 것: 손으로 만든 서브모델 — PCB(Hub 244) 꼴은 의미 번호 둘이 ezmodel-hub 목록과 같고, mock-aas 꼴은 모델 idShort 만 같고 데이터셋은 이름 짐작이다.
const prop = (idShort: string, value: string): SubmodelElement => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const col = (idShort: string, ...value: SubmodelElement[]): SubmodelElement => ({ modelType: "SubmodelElementCollection", idShort, value })
const sm = (idShort: string, ...submodelElements: SubmodelElement[]): Submodel => ({ idShort, id: `urn:${idShort}`, submodelElements })
const withSem = (s: Submodel, value: string): Submodel => ({ ...s, semanticId: { type: "ExternalReference", keys: [{ type: "GlobalReference", value }] } })
const MODEL_SEM = "https://ezmodel-hub.re.kr/Submodel/AIModelNameplateForManufacturing/1/0"
const DATASET_SEM = "https://ezmodel-hub.re.kr/Submodel/AIDatasetForManufacturing/1/0"

const assignOf = (a: ReturnType<typeof analyzeAas>): Record<string, AssetKind> => Object.fromEntries(a.submodels.map((s) => [s.key, s.autoKind]))

describe("1 단계 찾은 자리(0250)", () => {
  it("PCB 꼴: 의미 번호로 모델 · 데이터셋을 하나씩 찾고, 서브모델 이름 · 의미 번호 · 읽은 값을 준다", () => {
    const env = {
      submodels: [
        sm("Nameplate"),
        withSem(sm("PCB_Model", prop("Version", "1.2"), prop("Framework", "CatBoost"), col("Software", prop("ProgrammingLanguage", "Python 3.11"))), MODEL_SEM),
        withSem(sm("PCB_Data", col("Metadata", prop("FileType", "csv"))), DATASET_SEM),
      ],
    }
    const a = analyzeAas(env)
    const md = foundWhere(a, assignOf(a), "model")
    const ds = foundWhere(a, assignOf(a), "dataset")
    expect(md).toMatchObject({ found: true, submodel: "PCB_Model", by: "semantic", key: MODEL_SEM, basis: FOUND_TEXT.semantic })
    expect(ds).toMatchObject({ found: true, submodel: "PCB_Data", by: "semantic", key: DATASET_SEM })
    if (!md.found || !ds.found) throw new Error("찾아야 한다")
    expect(md.values.map((v) => v.value)).toEqual(["1.2", "CatBoost", "3.11"])
    // 데이터셋 버전은 없다 — 지어내지 않는다
    expect(ds.values).toEqual([
      { label: FOUND_TEXT.version, value: NOTE_TEXT.notInAas, missing: true },
      { label: FOUND_TEXT.fileType, value: "csv", missing: false },
    ])
  })

  it("mock-aas 꼴: 모델은 idShort 로, 데이터셋(AIDatasetNameplate)은 짐작이라고 말한다", () => {
    const a = analyzeAas({ submodels: [sm("AIModelNameplate"), sm("AIDatasetNameplate")] })
    const md = foundWhere(a, assignOf(a), "model")
    const ds = foundWhere(a, assignOf(a), "dataset")
    expect(md).toMatchObject({ found: true, by: "idShort", key: null, basis: FOUND_TEXT.idShort })
    expect(ds).toMatchObject({ found: true, by: "guess", submodel: "AIDatasetNameplate", basis: FOUND_TEXT.guess })
  })

  it("못 찾으면 서브모델 수와 함께 못 찾았다고만 말한다(짐작 0)", () => {
    const a = analyzeAas({ submodels: [sm("Documentation"), sm("TechnicalData")] })
    expect(a.submodels.every((s) => s.foundBy === null)).toBe(true)
    expect(foundWhere(a, assignOf(a), "model")).toEqual({ found: false, kind: "model", reason: FOUND_TEXT.notFound(2) })
  })

  it("근거는 지금 고른 서브모델의 것이다 — 고름이 비면 못 찾음", () => {
    const a = analyzeAas({ submodels: [withSem(sm("M"), MODEL_SEM)] })
    expect(foundWhere(a, { "urn:M": "none" }, "model").found).toBe(false)
  })

  it("정확 판별 근거: 의미 번호가 먼저, 다음 idShort, 못 맞추면 null", () => {
    expect(exactSubmodelMatch(withSem(sm("AIDataset"), MODEL_SEM))).toEqual({ kind: "model", by: "semantic", value: MODEL_SEM })
    expect(exactSubmodelMatch(sm("AINAMEPLATE"))).toEqual({ kind: "model", by: "idShort", value: "AINAMEPLATE" })
    expect(exactSubmodelMatch(sm("Documentation"))).toBeNull()
  })
})

// 2 단계 칸 단위 찬 것 · 남은 것
const model: ModelForm = {
  title: "", author: "", version: "v1.0", summary: "개요", framework: "", task: "Regression", license: "비공개",
  keywords: "제조", assetType: "package", artifactReference: "", dependencyReference: "",
}
const dataset: DatasetForm = { title: "진동", author: "", version: "v1.0", summary: "", detailType: "", keywords: "" }
const filled = { inferA2: true, inferA3: true, inferA4: false, modelArtifact: true, zipFile: false, weightsFile: true, entryFile: true, refInputFile: true, refAnswerFile: true, datasetFile: false, pythonVersion: true }
const inference: InferenceCheck = { modality: "tabular", outputTarget: "y", outputNames: ["y"], problem: "", classValues: [] }
const v = (given: { entryFile?: boolean; refAnswerFile?: boolean } = {}, inf: InferenceCheck = inference) => ({ model, dataset, filled, given, inference: inf })
const ids = (path: "zip" | "files" | null, hasEntry = true) => activeFor({ path, hasEntry }).map((q) => q.id)

describe("2 단계 칸 단위 찬 것 · 남은 것(0250)", () => {
  it("묶음(zip) 길에서는 파일을 하나씩 올리는 칸(모델 파일 · 실행 코드 · 기준 입력 · 기준 답)을 세지 않는다", () => {
    const states = fieldStatesOf(v(), ids("zip"))
    const counted = states.map((s) => s.field.id)
    expect(counted).toContain("bundleZip")
    for (const id of ["weights", "entry", "refInput", "refAnswer", "requirements"]) expect(counted).not.toContain(id)
    // 묻지 않는 칸(태스크) · 판정 없는 칸(AAS 확인 · 자산 유형 · 카테고리 · 고른 파일)은 없다
    for (const id of ["task", "aasConfirm", "assetType", "dsCategory", "dsFileRead"]) expect(counted).not.toContain(id)
  })

  it("판정은 다음으로 가는 판정과 같고, 비어서 통과하는 선택 파일 칸은 찬 것이 아니라 비워 둠이다", () => {
    const byId = Object.fromEntries(fieldStatesOf(v({ entryFile: false, refAnswerFile: false }), ids("files")).map((s) => [s.field.id, s.state]))
    expect(byId).toMatchObject({
      modality: "filled", outputTarget: "filled", problem: "missing", classValues: "missing",
      title: "missing", summary: "filled", keywords: "filled", license: "filled",
      weights: "filled", entry: "skipped", refAnswer: "skipped", refInput: "filled",
      dsFile: "missing", dsDetailType: "missing", dsTitle: "filled", dsSummary: "missing", dsKeywords: "missing",
    })
    // 골랐으면 찬 것
    const picked = Object.fromEntries(fieldStatesOf(v({ entryFile: true, refAnswerFile: true }), ids("files")).map((s) => [s.field.id, s.state]))
    expect(picked).toMatchObject({ entry: "filled", refAnswer: "filled" })
  })

  it("AAS 가 데이터셋 이름을 주면 이름 칸은 세지 않는다 — 칸 수는 칸 목록(countedFields)과 같다", () => {
    const list = fieldsForAas("PCB 검사 데이터")
    const states = fieldStatesOf(v(), ids("files"), list)
    expect(states.map((s) => s.field.id)).not.toContain("dsTitle")
    expect(states.length).toBe(countedFields(ids("files"), list).length)
  })

  it("추론 칸은 칸마다 판정한다 — 회귀면 라벨은 비워 둠, 문제 유형만 채우면 그 칸만 찬 것", () => {
    const st = (inf: Partial<InferenceCheck>) => Object.fromEntries(fieldStatesOf(v({}, { ...inference, ...inf }), ids("files")).map((s) => [s.field.id, s.state]))
    expect(st({ problem: "regression" })).toMatchObject({ problem: "filled", classValues: "skipped" })
    expect(st({ problem: "classification" })).toMatchObject({ problem: "filled", classValues: "missing" })
    expect(st({ problem: "classification", classValues: ["OK", "NG"] })).toMatchObject({ problem: "filled", classValues: "filled" })
    expect(st({ outputTarget: "", outputNames: ["y"] })).toMatchObject({ outputTarget: "missing", outputNames: "filled" })
  })

  it("물음 판정과 칸 판정이 같은 근원이다: 물음이 찼다 ⇔ 그 물음의 센 칸에 남은 것이 없다", () => {
    const combos: InferenceCheck[] = [
      inference,
      { ...inference, modality: "" },
      { ...inference, outputTarget: "", outputNames: [] },
      { ...inference, outputNames: [] },
      { ...inference, problem: "regression" },
      { ...inference, problem: "classification", classValues: ["a"] },
      { ...inference, problem: "classification", classValues: ["a", "b"] },
      { ...inference, problem: "binary_classification", classValues: ["a", "b"] },
    ]
    for (const inf of combos) {
      const r = inferenceReady({ ...inf })
      const vals = { ...v({}, inf), filled: { ...filled, inferA2: r.A2, inferA3: r.A3, inferA4: r.A4 } }
      const ready = readyOf(vals)
      const states = fieldStatesOf(vals, ids("files"))
      for (const q of ["A2", "A3", "A4"] as const) {
        const noneMissing = states.filter((s) => s.field.question === q).every((s) => s.state !== "missing")
        expect(noneMissing, `${q} ${JSON.stringify(inf)}`).toBe(ready[q])
      }
    }
  })

  it("한 묶음 안에서 센 칸 이름이 겹치지 않는다 — 모델 패키지면 M1 은 「올리기 방법」", () => {
    for (const [path, packaged] of [["zip", true], ["files", true], [null, false]] as const) {
      const names = fieldStatesOf(v(), ids(path)).filter((s) => ["M1", "MZ", "MF", "ME", "MR", "M2", "M3", "M4"].includes(s.field.question)).map((s) => tallyLabel(s.field.id, packaged))
      expect(new Set(names).size, `${path}: ${names.join(" / ")}`).toBe(names.length)
    }
    expect(tallyLabel("file", true)).toBe("올리기 방법")
  })

  it("모든 칸에 한글 이름이 있다(칸 키가 화면에 나가지 않는다)", () => {
    for (const f of FIELDS) {
      const label = FIELD_LABEL[f.id]
      expect(label, f.id).toMatch(/[가-힣]/)
      expect(label).not.toBe(f.id)
    }
  })
})
