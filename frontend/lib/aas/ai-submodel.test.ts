import { describe, expect, it } from "vitest"

import type { Submodel, SubmodelElement } from "./aas-types"
import {
  classNames,
  dataCategoryFromFileType,
  exactSubmodelKind,
  inferenceFieldsGap,
  inferencePrefill,
  INFERENCE_GAP_REASON,
  OUTPUT_NAMES_REASON,
  submodelSections,
} from "./ai-submodel"
import { analyzeAas } from "./extract-metadata"

// 가짜로 본 것: 손으로 만든 작은 서브모델. 진짜 Hub 응답의 모양은 끝 시험이 본다.
const prop = (idShort: string, value: string): SubmodelElement => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const mlp = (idShort: string, ...texts: [string, string][]): SubmodelElement => ({
  modelType: "MultiLanguageProperty",
  idShort,
  value: texts.map(([language, text]) => ({ language, text })),
})
const col = (idShort: string, ...value: SubmodelElement[]): SubmodelElement => ({ modelType: "SubmodelElementCollection", idShort, value })
const sm = (idShort: string, ...submodelElements: SubmodelElement[]): Submodel => ({ idShort, id: `urn:${idShort}`, submodelElements })
const withSem = (s: Submodel, value: string): Submodel => ({ ...s, semanticId: { type: "ExternalReference", keys: [{ type: "GlobalReference", value }] } })

const labels = (...names: string[]) =>
  sm("AIDatasetForManufacturing", col("Labeled", col("Classification", col("Labels", ...names.map((n, i) => col(`Label${i}`, prop("ClassName", n)))))))
const model = (inputs: SubmodelElement[], outputs: SubmodelElement[] = []) => sm("AIModelNameplateForManufacturing", col("Inputs", ...inputs), col("Outputs", ...outputs))

describe("서브모델 정확 판별", () => {
  it("idShort · 의미 번호가 목록과 같으면 종류를 돌려준다(ForManufacturing 포함)", () => {
    expect(exactSubmodelKind(sm("AIDatasetForManufacturing"))).toBe("dataset")
    expect(exactSubmodelKind(sm("AINAMEPLATE"))).toBe("model")
    expect(exactSubmodelKind(withSem(sm("x"), "https://ezmodel-hub.re.kr/Submodel/AIModelNameplateForManufacturing/1/0"))).toBe("model")
    expect(exactSubmodelKind(sm("Documentation"))).toBeNull()
  })

  it("이름판 설명에 dataset 이 있어도 이름판이고, 짐작만 된 다른 서브모델은 밀려난다", () => {
    const plate = { ...sm("AIModelNameplateForManufacturing"), description: [{ language: "en", text: "trained on a dataset" }] }
    const guess = sm("TrainingDatasetNotes") // 이름만 보면 dataset 으로 짐작되지만 정확히 맞는 데이터셋이 따로 있다
    const a = analyzeAas({ submodels: [guess, plate, sm("AIDataset")] })
    expect(a.submodels.map((d) => d.autoKind)).toEqual(["none", "model", "dataset"])
    expect(analyzeAas({ submodels: [guess] }).datasetKey).toBe("urn:TrainingDatasetNotes") // 정확히 맞는 것이 없으면 짐작이 남는다
  })
})

describe("구역 펴기", () => {
  it("잎을 경로와 함께 펴고 빈 값 · 자리 표시 글은 뺀다(다국어는 ko 우선, 범위는 min~max)", () => {
    const s = sm(
      "N",
      col("Details", prop("A", "x"), prop("B", "Null"), col("Inner", mlp("C", ["en", "e"], ["ko", "한"]), { modelType: "Range", idShort: "R", min: 1, max: 5 })),
      col("Empty", prop("E", "")),
    )
    expect(submodelSections(s)).toEqual([
      { title: "Details", rows: [{ path: "A", value: "x" }, { path: "Inner / C", value: "한" }, { path: "Inner / R", value: "1~5" }] },
    ])
  })
})

describe("데이터셋 클래스 이름 · 데이터 카테고리", () => {
  it("빈 템플릿은 비고, 이름은 그대로(0:정상) 한 번씩만, 자리 표시 글은 뺀다", () => {
    expect(classNames(labels(""))).toEqual([])
    expect(classNames(labels("0:정상", "1:불량", "0:정상", "None"))).toEqual(["0:정상", "1:불량"])
  })

  it("파일 형식 글에서 처음 알려진 낱말로 정한다", () => {
    expect(dataCategoryFromFileType("CSV (UTF-8 BOM)")).toBe("표형 데이터")
    expect(dataCategoryFromFileType(".csv")).toBe("표형 데이터")
    expect(dataCategoryFromFileType("parquet")).toBe("표형 데이터")
    expect(dataCategoryFromFileType("image/png")).toBe("이미지 데이터")
    expect(dataCategoryFromFileType("hdf5")).toBe("기타 데이터")
  })
})

describe("추론 세 칸 미리 채우기", () => {
  it("입력 종류: 알려진 낱말이면 aas, 긴 한글 설명 · text 는 값 없이 AAS 글만 남긴다", () => {
    const tab = inferencePrefill(model([prop("KindOfInput", "Tabular Data")]), undefined).modality
    expect(tab).toEqual({ value: "tabular", source: "aas", from: "Inputs / KindOfInput", raw: "Tabular Data" })
    const long = inferencePrefill(model([prop("KindOfInput", "코일 단위 표형 데이터")]), undefined).modality
    expect(long).toMatchObject({ value: "", source: null, raw: "코일 단위 표형 데이터" })
    expect(inferencePrefill(model([prop("KindOfInput", "텍스트")]), undefined).modality).toMatchObject({ value: "", source: null, raw: "텍스트" })
  })

  it("출력 대상: Metadata 아래 TargetVariable, 없거나 Null 이면 비운다", () => {
    const ds = (v?: string) => sm("AIDataset", col("Metadata", ...(v === undefined ? [] : [prop("TargetVariable", v)])))
    expect(inferencePrefill(undefined, ds("label")).outputTarget).toMatchObject({ value: "label", source: "aas", from: "Metadata / TargetVariable" })
    expect(inferencePrefill(undefined, ds()).outputTarget.value).toBe("")
    expect(inferencePrefill(undefined, ds("Null")).outputTarget).toMatchObject({ value: "", source: null, raw: null })
  })

  it("출력 이름: Dimension<번호> 의 Result — 쌍점 앞 · ; 나눔, DimensionN 은 안 읽고 글만 남긴다", () => {
    const dim = (id: string, text: string) => col(id, prop("Size", "2"), mlp("Result", ["ko", text]))
    expect(inferencePrefill(model([], [dim("Dimension1", "label: 판정")]), undefined).outputNames).toMatchObject({ value: ["label"], source: "aas" })
    expect(inferencePrefill(model([], [dim("Dimension2", "b"), dim("Dimension1", "a;c")]), undefined).outputNames.value).toEqual(["a", "c", "b"])
    expect(inferencePrefill(model([], [dim("DimensionN", "분류 결과 설명")]), undefined).outputNames).toMatchObject({ value: [], source: null, raw: "분류 결과 설명" })
  })
})

describe("추론 세 칸 빈 곳 · 출력 이름 규칙", () => {
  const ok = { modality: "tabular", outputTarget: "label", outputNames: ["label"] }
  it("하나라도 비면 까닭 글, 다 차면 null", () => {
    expect(inferenceFieldsGap(ok)).toBeNull()
    expect(inferenceFieldsGap({ ...ok, outputNames: [] })).toBe(INFERENCE_GAP_REASON)
    expect(inferenceFieldsGap({ ...ok, modality: "" })).toBe(INFERENCE_GAP_REASON)
  })

  it("쌍점 · 128자 초과 · 겹침 · 64개 초과 이름은 서비스가 400 을 내기 전에 막는다", () => {
    expect(OUTPUT_NAMES_REASON).toBe("출력 이름은 ; 로 나눈 이름이어야 합니다(쌍점 없이 · 이름마다 128자 이하 · 겹치지 않게).")
    for (const outputNames of [["a:b"], ["x".repeat(129)], ["a", "a"], Array.from({ length: 65 }, (_, i) => `n${i}`)]) {
      expect(inferenceFieldsGap({ ...ok, outputNames })).toBe(OUTPUT_NAMES_REASON)
    }
    expect(inferenceFieldsGap({ ...ok, outputNames: ["x".repeat(128), ...Array.from({ length: 63 }, (_, i) => `n${i}`)] })).toBeNull()
  })
})
