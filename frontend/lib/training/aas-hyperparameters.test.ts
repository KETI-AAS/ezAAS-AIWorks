import { describe, expect, it } from "vitest"

import { AAS_HP_REASONS, parseHyperparameterLine, readAasHyperparameters } from "./aas-hyperparameters"

// 모델 AAS 의 학습 설정 한 줄 읽기. 견본은 꼴만 같은 지어낸 AAS 다(실제 모델 AAS 내용은 리포에 넣지 않는다).
// 못 보는 것: 등록 서비스가 실제로 주는 AAS(라우트 · 화면 시험이 가짜 응답으로 본다).
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const smc = (idShort: string, value: unknown[]) => ({ modelType: "SubmodelElementCollection", idShort, value })
const plate = (idShort: string, line: string | null) => ({
  modelType: "Submodel",
  idShort,
  submodelElements: [
    prop("Version", "1"),
    smc("AITypeSpecificInformation", line === null ? [] : [smc("Hyperparameter", [prop("Hyperparameter", line)])]),
  ],
})
const env = (...submodels: unknown[]) => ({ assetAdministrationShells: [], submodels })

describe("모델 AAS 학습 설정 읽기", () => {
  it("명판의 「이름=값」 줄을 엔진 칸 이름 그대로 읽고 어디서 읽었는지 적는다", () => {
    const r = readAasHyperparameters(env(plate("AIModelNameplateForManufacturing", "iterations=300, depth=4, learning_rate=0.08, l2_leaf_reg=5")))
    expect(r).toEqual({
      kind: "found",
      values: { iterations: "300", depth: "4", learning_rate: "0.08", l2_leaf_reg: "5" },
      from: "AIModelNameplateForManufacturing / AITypeSpecificInformation / Hyperparameter / Hyperparameter",
      skipped: 0,
    })
  })

  it("엔진이 만든 명판의 「; random_seed=…; split=…」 꼬리는 읽지 않는다", () => {
    const r = readAasHyperparameters(env(plate("AIModelNameplate", "depth=6, iterations=500; random_seed=42; split=random")))
    expect(r).toEqual({ kind: "found", values: { depth: "6", iterations: "500" }, from: "AIModelNameplate / AITypeSpecificInformation / Hyperparameter / Hyperparameter", skipped: 0 })
  })

  it("칸이 없거나 비었거나 꼴이 틀리면 까닭을 주고 값을 지어내지 않는다", () => {
    expect(readAasHyperparameters(null)).toEqual({ kind: "none", reason: AAS_HP_REASONS.noEnvironment })
    expect(readAasHyperparameters(env(), "too_large")).toEqual({ kind: "none", reason: AAS_HP_REASONS.omitted })
    expect(readAasHyperparameters(env({ modelType: "Submodel", idShort: "Nameplate", submodelElements: [] }))).toEqual({ kind: "none", reason: AAS_HP_REASONS.noNameplate })
    expect(readAasHyperparameters(env(plate("AIModelNameplate", null)))).toEqual({ kind: "none", reason: AAS_HP_REASONS.noElement })
    expect(readAasHyperparameters(env(plate("AIModelNameplate", "Null")))).toEqual({ kind: "none", reason: AAS_HP_REASONS.empty })
    expect(readAasHyperparameters(env(plate("AIModelNameplate", "depth 6, iterations")))).toEqual({ kind: "none", reason: AAS_HP_REASONS.unreadable })
  })

  it("꼴이 맞는 조각만 읽고 틀린 조각은 세어 둔다 — 같은 이름 두 번은 그 이름을 통째로 뺀다", () => {
    expect(parseHyperparameterLine(" depth = 4 ,iterations=500 ")).toEqual({ values: { depth: "4", iterations: "500" }, skipped: 0 })
    // 값 안의 쉼표(목록 값)는 조각을 깨지만 다른 칸은 그대로 읽힌다
    expect(parseHyperparameterLine("depth=4, class_weights=[1, 2], iterations=500")).toEqual({ values: { depth: "4", class_weights: "[1", iterations: "500" }, skipped: 1 })
    expect(parseHyperparameterLine("depth=, iterations=500")).toEqual({ values: { iterations: "500" }, skipped: 1 })
    expect(parseHyperparameterLine("depth=4, depth=5, iterations=500")).toEqual({ values: { iterations: "500" }, skipped: 2 })
    expect(parseHyperparameterLine("depth=4, depth=5")).toBeNull()
    expect(parseHyperparameterLine("; random_seed=1")).toBeNull()
  })
})
