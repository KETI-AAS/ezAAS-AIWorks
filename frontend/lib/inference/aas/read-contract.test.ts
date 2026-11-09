import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, test } from "vitest"

import type { ContractResult } from "../contract"
import { readContractFromAas } from "./read-contract"

const P = (idShort: string, value: string, valueType = "xs:string") => ({ modelType: "Property", idShort, valueType, value })
const L = (idShort: string, vt: string, vals: string[]) => ({
  modelType: "SubmodelElementList",
  idShort,
  typeValueListElement: "Property",
  valueTypeListElement: vt,
  value: vals.map((value) => ({ modelType: "Property", valueType: vt, value })),
})
const C = (value: unknown[], idShort?: string) => ({ modelType: "SubmodelElementCollection", ...(idShort ? { idShort } : {}), value })
const list = (idShort: string, items: unknown[]) => ({
  modelType: "SubmodelElementList",
  idShort,
  typeValueListElement: "SubmodelElementCollection",
  value: items,
})
const sub = (elements: unknown[]) => ({ modelType: "Submodel", idShort: "InferenceInterface", id: "urn:test", submodelElements: elements })
const okOut = C([P("name", "y"), P("kind", "value")])
const okIn = C([P("name", "x"), P("dtype", "float")])

const load = (id: string) => JSON.parse(readFileSync(path.join(process.cwd(), "dev-data", "aas", `${id}.json`), "utf8"))
const problems = (r: ContractResult) => (r.ok ? [] : r.problems)
const paths = (r: ContractResult) => problems(r).map((p) => p.path)

test("예지 보전 개발 파일: 입력 여섯 개를 순서대로, 범주 변환과 단위까지 읽는다", () => {
  const r = readContractFromAas(load("predictive-maintenance"))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.contract.source).toBe("aas")
  expect(r.contract.inputs.map((i) => i.name)).toEqual([
    "air_temperature_k", "process_temperature_k", "rotational_speed_rpm", "torque_nm", "tool_wear_min", "product_type",
  ])
  expect(r.contract.inputs[3]).toMatchObject({ dtype: "float", unit: "Nm", trainMin: 3.8, trainMax: 76.6, required: true })
  expect(r.contract.inputs[5].allowedValues).toEqual(["L", "M", "H"])
  expect(r.contract.inputs[5].valueMapping).toEqual({ L: 0, M: 1, H: 2 })
  expect(r.contract.outputs.map((o) => [o.name, o.kind])).toEqual([["machine_failure", "label"], ["probability", "probability"]])
  expect(r.notes).toEqual([])
})

test("범주 변환은 category · model_value 묶음 목록이라 한 글자 · 한글 · 공백 범주도 담고, 깨진 묶음은 알린다", () => {
  const pair = (category: string, value: string) =>
    C([P("category", category), P("model_value", value, "xs:int")])
  const r = readContractFromAas(
    sub([
      list("Inputs", [
        C([
          P("name", "grade"),
          P("dtype", "category"),
          L("allowed_values", "xs:string", ["A", "정상 품목"]),
          list("value_mapping", [pair("A", "0"), pair("정상 품목", "1"), C([P("category", "빠진 값")])]),
        ]),
      ]),
      list("Outputs", [okOut]),
    ]),
  )
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.contract.inputs[0].valueMapping).toEqual({ A: 0, "정상 품목": 1 })
  expect(r.notes.map((n) => n.path)).toEqual(["InferenceInterface/Inputs[0]/value_mapping[2]"])
})

test("차량 검사 개발 파일: 이미지 입력의 크기 · 정규화 · 형식을 읽는다", () => {
  const r = readContractFromAas(load("yolov8-car-inspection"))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.contract.inputs[0]).toMatchObject({
    dtype: "image",
    inputSize: [640, 640],
    colorMode: "RGB",
    normalization: { mean: [0, 0, 0], std: [1, 1, 1] },
    fileFormats: ["jpg", "png"],
  })
  expect(r.contract.outputs[0].kind).toBe("boxes")
})

test("OCR 개발 파일은 막힌다: dtype 없음과 Outputs 없음 둘 다", () => {
  const r = readContractFromAas(load("ocr-text-recognition"))
  expect(r.ok).toBe(false)
  expect(paths(r).sort()).toEqual(["InferenceInterface/Inputs[0]/dtype", "InferenceInterface/Outputs"])
})

test("Environment 로 감싸도 idShort 로 서브모델을 찾는다", () => {
  const other = { modelType: "Submodel", idShort: "Other", id: "o", submodelElements: [] }
  const env = { submodels: [other, sub([list("Inputs", [okIn]), list("Outputs", [okOut])])] }
  const r = readContractFromAas(env)
  expect(r.ok && r.contract.inputs.map((i) => i.name)).toEqual(["x"])
})

test("서브모델이 없으면 InferenceInterface 없음 문제 하나", () => {
  const r = readContractFromAas({ submodels: [{ modelType: "Submodel", idShort: "Other", submodelElements: [] }] })
  expect(r).toEqual({
    ok: false,
    source: "aas",
    problems: [{ path: "InferenceInterface", message: "이 모델의 AAS 에 InferenceInterface 서브모델이 없다." }],
  })
})

test("Inputs 가 비어 있거나 Outputs 가 없으면 각각 막힌다", () => {
  expect(paths(readContractFromAas(sub([list("Inputs", []), list("Outputs", [okOut])])))).toEqual(["InferenceInterface/Inputs"])
  expect(paths(readContractFromAas(sub([list("Inputs", [okIn])])))).toEqual(["InferenceInterface/Outputs"])
})

test("dtype 이 없는 입력은 몇 번째인지 경로로 알리고, 이름이 겹치면 막힌다", () => {
  const miss = readContractFromAas(sub([list("Inputs", [okIn, C([P("name", "b")])]), list("Outputs", [okOut])]))
  expect(paths(miss)).toEqual(["InferenceInterface/Inputs[1]/dtype"])
  const dup = readContractFromAas(sub([list("Inputs", [okIn, okIn]), list("Outputs", [okOut])]))
  expect(paths(dup)).toEqual(["InferenceInterface/Inputs[1]/name"])
})

test("category 에 allowed_values 가 없으면 막힌다", () => {
  const r = readContractFromAas(sub([list("Inputs", [C([P("name", "t"), P("dtype", "category")])]), list("Outputs", [okOut])]))
  expect(paths(r)).toEqual(["InferenceInterface/Inputs[0]/allowed_values"])
})

test("image 에서 크기 · 색 · 정규화 · 형식이 빠지면 각각 막힌다", () => {
  const img = C([P("name", "i"), P("dtype", "image"), L("input_size", "xs:int", ["640"])])
  const r = readContractFromAas(sub([list("Inputs", [img]), list("Outputs", [okOut])]))
  expect(paths(r).sort()).toEqual(
    ["file_formats", "input_size", "color_mode", "normalization"].map((s) => `InferenceInterface/Inputs[0]/${s}`).sort(),
  )
})

test("모르는 dtype 과 kind 는 그대로 두고 알림만 남긴다. 숫자 아닌 train_min 은 무시, is_required 이상값은 필수", () => {
  const odd = C([P("name", "z"), P("dtype", "tensor"), P("train_min", "abc"), P("is_required", "maybe")])
  const out = C([P("name", "o"), P("kind", "heatmap")])
  const r = readContractFromAas(sub([list("Inputs", [odd]), list("Outputs", [out])]))
  expect(r.ok).toBe(true)
  if (!r.ok) return
  expect(r.contract.inputs[0]).toEqual({ name: "z", dtype: "tensor", required: true })
  expect(r.contract.outputs[0].kind).toBe("heatmap")
  expect(r.notes.map((n) => n.path).sort()).toEqual([
    "InferenceInterface/Inputs[0]/dtype",
    "InferenceInterface/Inputs[0]/is_required",
    "InferenceInterface/Inputs[0]/train_min",
    "InferenceInterface/Outputs[0]/kind",
  ])
})

test("문제는 처음 하나가 아니라 전부 모아서 돌려준다", () => {
  const inputs = [C([P("dtype", "float")]), C([P("name", "a"), P("dtype", "category")]), C([P("name", "a"), P("dtype", "float")])]
  const outputs = [C([P("name", "o")])]
  const r = readContractFromAas(sub([list("Inputs", inputs), list("Outputs", outputs)]))
  expect(paths(r)).toEqual([
    "InferenceInterface/Inputs[0]/name",
    "InferenceInterface/Inputs[1]/allowed_values",
    "InferenceInterface/Inputs[2]/name",
    "InferenceInterface/Outputs[0]/kind",
  ])
})

test("엉뚱한 입력에도 던지지 않고 막힌 결과를 준다", () => {
  for (const junk of [null, undefined, 42, "x", [], {}, { submodels: "no" }, sub([{ modelType: "x", idShort: "Inputs", value: 5 }])]) {
    expect(readContractFromAas(junk).ok).toBe(false)
  }
})
