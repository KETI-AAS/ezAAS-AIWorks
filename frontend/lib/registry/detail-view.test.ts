import { describe, expect, it } from "vitest"

import type { ContractResult } from "@/lib/inference/contract"
import { NO_METRIC } from "@/lib/registry-data"
import { metricName } from "@/lib/training/korean-names"

import { modelItem } from "./catalog-fixtures"
import { toModel } from "./catalog-adapter"
import { dataTypeText, engineIoOf, headlineOf, INPUT_NOT_READY, INPUT_UNREACHABLE, performanceRows, supportedFramework } from "./detail-view"

const contract = (inputs: { name: string; dtype: string; required: boolean }[]): ContractResult => ({
  ok: true,
  notes: [],
  contract: {
    source: "engine", provenance: "real", versionId: 71, answerShape: "record", problemType: null,
    inputs,
    outputs: [{ name: "Y1", kind: "number", description: "두께" }],
  },
})

describe("입력 표 = 엔진 입력 계약", () => {
  it("칸 이름은 그대로 · 자료형은 한글 · 필수 여부를 옮긴다", () => {
    const io = engineIoOf(contract([{ name: "IN/OUT GAP", dtype: "float", required: true }, { name: "memo", dtype: "string", required: false }]))
    expect(io).toEqual({
      kind: "ready",
      inputs: [{ name: "IN/OUT GAP", dtype: "실수", required: true }, { name: "memo", dtype: "글자", required: false }],
      outputs: [{ name: "Y1", meaning: "두께" }],
    })
  })
  it("이미지 입력은 코드 대신 한글 이름이다", () => {
    const io = engineIoOf(contract([{ name: "image", dtype: "image", required: true }]))
    expect(io.kind === "ready" && io.inputs[0].dtype).toBe("이미지 파일")
    expect(io.kind === "ready" && /[A-Za-z]{3,}/.test(io.inputs[0].name.replace(/\(.*\)/, ""))).toBe(false)
  })
  it("계약이 없으면 줄 없이 까닭 한 줄만 — 준비 전과 못 읽음을 가른다", () => {
    expect(engineIoOf({ ok: false, source: "engine", problems: [{ path: "prepare", message: "x" }] })).toEqual({ kind: "not_ready", line: INPUT_NOT_READY })
    expect(engineIoOf({ ok: false, source: "engine", problems: [{ path: "engine", message: "x" }] })).toEqual({ kind: "not_ready", line: INPUT_UNREACHABLE })
  })
})

describe("지원 환경의 도구", () => {
  const overrides = { ai_framework: { source: "user", value: "catboost", aas_value: "scikit-learn 1.7", actor: 43, at: "2026-12-04T12:41:04+00:00" } }
  it("고친 값이 있으면 고친 값이 앞이고 출처를 함께 준다", () => {
    const got = supportedFramework("scikit-learn 1.7", overrides)
    expect(got.text).toBe("CatBoost")
    expect(got.override?.aasValue).toBe("scikit-learn 1.7")
  })
  it("뒷단이 이미 고친 값을 앞세워 주어도(0270) 고친 칸 출처를 그대로 준다", () => {
    const got = supportedFramework("catboost", overrides)
    expect(got.text).toBe("CatBoost")
    expect(got.override?.aasValue).toBe("scikit-learn 1.7")
  })
  it("뒤 버전이 자기 도구를 적었으면 고침을 덧씌우지 않는다", () => {
    expect(supportedFramework("xgboost", overrides)).toEqual({ text: "xgboost", override: null })
  })
  it("고침이 없으면 목록 값, 값도 없으면 —", () => {
    expect(supportedFramework("CatBoost", {})).toEqual({ text: "CatBoost", override: null })
    expect(supportedFramework(null, undefined)).toEqual({ text: "—", override: null })
  })
})

describe("학습 성능 = 그 과제의 지표만", () => {
  it("회귀는 오차 셋이고 분류 지표가 섞여 있어도 내지 않는다", () => {
    const rows = performanceRows("Regression", { rmse: 0.0421, mae: 0.0312, accuracy: 0.9 })
    expect(rows.map((r) => [r.label, r.text])).toEqual([
      ["평균 제곱근 오차 (RMSE)", "0.0421"], ["평균 절대 오차 (MAE)", "0.0312"], ["결정 계수 (R²)", NO_METRIC],
    ])
  })
  it("명판의 mape 는 있을 때만 % 로 더한다", () => {
    const rows = performanceRows("Regression", { mape: 1.25 })
    expect(rows.at(-1)).toMatchObject({ label: "평균 절대 백분율 오차 (MAPE)", text: "1.25%" })
    expect(metricName("mape").better).toBe("낮을수록")
  })
  it("분류는 네 칸 + 있는 구분력 점수, 값은 % 이고 회귀 지표는 내지 않는다", () => {
    const rows = performanceRows("Classification", { accuracy: 0.991, roc_auc: 0.9799, rmse: 1 })
    expect(rows.map((r) => [r.label, r.text])).toEqual([
      ["정확도 (Accuracy)", "99.1%"], ["정밀도 (Precision)", NO_METRIC], ["재현율 (Recall)", NO_METRIC], ["F1 점수 (F1)", NO_METRIC], ["곡선 아래 면적 (ROC-AUC)", "98%"],
    ])
  })
  it("지표 이름 · 설명의 영어는 괄호 안 병기뿐이다", () => {
    const all = [...performanceRows("Regression", { mape: 1 }), ...performanceRows("Classification", { roc_auc: 1, f1_macro: 1 })]
    expect(all.filter((r) => /[A-Za-z]{2,}/.test(`${r.label} ${r.hint}`.replace(/\([^)]*\)/g, "")))).toEqual([])
  })
  it("연결된 모델 카드의 대표 지표도 과제를 따른다", () => {
    expect(headlineOf(toModel(modelItem({ task_type: "regression", metrics: { rmse: 0.5 } })))).toMatchObject({ label: "평균 제곱근 오차 (RMSE)", text: "0.5" })
    expect(headlineOf(toModel(modelItem({ metrics: { accuracy: 0.992 } })))).toMatchObject({ label: "정확도 (Accuracy)", text: "99.2%" })
  })
})

describe("모르는 데이터 유형", () => {
  const known = { dataType: "이미지" }
  const unknown = { dataType: "정형 데이터", dataTypeUnknown: true }
  it("자리 채움 값은 보이지 않고 「—」, 뒤에 아는 값이 있으면 그 값", () => {
    expect(dataTypeText(unknown)).toBe("—")
    expect(dataTypeText(undefined, unknown)).toBe("—")
    expect(dataTypeText(unknown, known)).toBe("이미지")
    expect(dataTypeText(known, unknown)).toBe("이미지")
  })
})
