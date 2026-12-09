import { expect, test } from "vitest"

import { NO_BASE_MODEL_ANSWER, baseModelWords } from "@/lib/register/base-model"
import { slotHeaders } from "@/lib/register/request-slots"
import { slotValues } from "@/lib/register/step2-fields"

import { aasBaseModel } from "./base-model"

const prop = (idShort: string, value: string) => ({ idShort, modelType: "Property", value })
const smc = (idShort: string, ...value: object[]) => ({ idShort, modelType: "SubmodelElementCollection", value })
const plate = (...children: object[]) => ({ submodelElements: [smc("AITypeSpecificInformation", ...children)] })

// 서비스 tests/test_ancestry.py 의 base_model_of 와 같은 갈래
test("AAS 바탕 모델 이름: 어느 깊이든 하나일 때만 · 빈 글은 없음", () => {
  expect(aasBaseModel(plate(smc("LLMSpecificInformation", smc("TransferLearning", prop("Name", "Qwen2.5-7B"))), smc("TransferLearning", prop("Name", " "))))).toBe("Qwen2.5-7B")
  expect(aasBaseModel(plate(smc("TransferLearning", { idShort: "Name", modelType: "MultiLanguageProperty", value: [{ language: "en", text: "Llama-3-8B" }] })))).toBe("Llama-3-8B")
  expect(aasBaseModel(plate(smc("A", smc("TransferLearning", prop("Name", "Qwen"))), smc("B", smc("TransferLearning", prop("Name", "Llama")))))).toBeNull()
  expect(aasBaseModel(plate(smc("TransferLearning", prop("Name", ""))))).toBeNull()
  expect(aasBaseModel(undefined)).toBeNull()
})

test("답은 X-Base-Model 로 간다 — 이름 · 없음은 퍼센트 인코딩 · 비면 안 보낸다", () => {
  const model = { title: "", author: "", version: "", summary: "", framework: "", task: "", license: "", keywords: "", assetType: "package" as const, artifactReference: "", dependencyReference: "" }
  const dataset = { title: "", author: "", version: "", summary: "", detailType: "", keywords: "" }
  const header = (baseModel?: string) => slotHeaders(slotValues({ model: { ...model, baseModel }, dataset }))["X-Base-Model"]
  expect(decodeURIComponent(header(" 바탕 모델 가 ")!)).toBe("바탕 모델 가")
  expect(header(NO_BASE_MODEL_ANSWER)).toBe("__none__")
  expect([header(""), header(undefined)]).toEqual([undefined, undefined])
  expect(baseModelWords(NO_BASE_MODEL_ANSWER)).toBe("없음 — 처음부터 학습")
})
