import { describe, expect, it } from "vitest"

import {
  METRIC_NAME_TABLE,
  algorithmName,
  dtypeName,
  PARAM_NAME_TABLE,
  TRAINING_STEP_NAMES,
  isRatioMetric,
  metricName,
  paramName,
  problemName,
  splitMethodName,
} from "./korean-names"

// 엔진 표 사본(D:\AAS-DeployEngine\repository 커밋 48ded4c).
//   매개변수: src/aas_engine/training/algorithms.py 36-71
//   지표: src/aas_engine/training/validation.py 29-47 (문제 종류 셋의 합집합)
// 못 보는 것: 엔진이 이름을 새로 늘린 뒤의 모습(그때는 이 사본과 표를 함께 고친다).
const ENGINE_PARAMS: Record<string, string[]> = {
  catboost: ["iterations", "depth", "learning_rate", "l2_leaf_reg"],
  xgboost: ["n_estimators", "max_depth", "learning_rate", "subsample"],
  lightgbm: ["n_estimators", "num_leaves", "learning_rate", "min_child_samples"],
  random_forest: ["n_estimators", "max_depth", "min_samples_leaf"],
}
const ENGINE_METRICS = ["accuracy", "f1", "roc_auc", "f1_macro", "rmse", "mae", "r2"]
const LATIN = /[A-Za-z]/

describe("한글 이름표", () => {
  it("엔진 매개변수 15칸이 하나도 빠짐 없이 · 남음 없이 이름을 가진다", () => {
    expect(Object.keys(PARAM_NAME_TABLE).sort()).toEqual(Object.keys(ENGINE_PARAMS).sort())
    let count = 0
    for (const [algorithm, names] of Object.entries(ENGINE_PARAMS)) {
      expect(Object.keys(PARAM_NAME_TABLE[algorithm]).sort()).toEqual([...names].sort())
      for (const n of names) {
        expect(paramName(algorithm, n).label).not.toBe("이름표 없는 설정")
        count++
      }
    }
    expect(count).toBe(15)
  })

  it("엔진 지표 일곱이 하나도 빠짐 없이 · 남음 없이 이름을 가지고 순서가 표 순서다", () => {
    expect(Object.keys(METRIC_NAME_TABLE)).toEqual(ENGINE_METRICS)
    for (const n of ENGINE_METRICS) expect(metricName(n).label).not.toBe("이름표 없는 지표")
  })

  it("설계 표의 이름과 좋은 쪽이 그대로다", () => {
    expect(paramName("catboost", "iterations")).toEqual({ label: "반복 횟수 (Iterations)", hint: "트리를 몇 번 쌓을지" })
    expect(paramName("xgboost", "n_estimators").label).toBe("트리 개수 (Estimators)")
    expect(paramName("lightgbm", "num_leaves").label).toBe("리프 수 (num_leaves)")
    expect(paramName("random_forest", "min_samples_leaf").label).toBe("리프 최소 샘플 수 (min_samples_leaf)")
    expect(ENGINE_METRICS.map((n) => metricName(n).label)).toEqual([
      "정확도 (Accuracy)", "F1 점수 (F1)", "곡선 아래 면적 (ROC-AUC)", "매크로 F1 (Macro F1)", "평균 제곱근 오차 (RMSE)", "평균 절대 오차 (MAE)", "결정 계수 (R²)",
    ])
    expect(ENGINE_METRICS.map((n) => metricName(n).better)).toEqual([
      "높을수록", "높을수록", "높을수록", "높을수록", "낮을수록", "낮을수록", "높을수록",
    ])
  })

  it("모르는 칸 · 지표 · 방법은 영어를 내지 않고 이름 없음 글을 낸다", () => {
    expect(paramName("catboost", "task_type")).toEqual({ label: "이름표 없는 설정", hint: "엔진에 새로 생긴 설정입니다." })
    expect(paramName("new_algo", "iterations").label).toBe("이름표 없는 설정")
    expect(paramName("constructor", "x").label).toBe("이름표 없는 설정")
    expect(metricName("log_loss").label).toBe("이름표 없는 지표")
    expect(metricName("toString").label).toBe("이름표 없는 지표")
    expect(LATIN.test(problemName("graph") + splitMethodName("grouped"))).toBe(false)
  })

  it("모든 이름 · 설명 · 문제 종류 · 나눔 · 단계 이름에 라틴 글자는 설정 이름의 괄호 안 영어 병기(와 L2 · F1)뿐이다", () => {
    const texts: string[] = []
    for (const table of Object.values(PARAM_NAME_TABLE)) for (const h of Object.values(table)) texts.push(h.label, h.hint)
    for (const m of Object.values(METRIC_NAME_TABLE)) texts.push(m.label, m.hint, m.better)
    texts.push(paramName("x", "y").label, paramName("x", "y").hint, metricName("z").label, metricName("z").hint)
    for (const p of ["binary_classification", "multiclass_classification", "regression", "clustering"]) texts.push(problemName(p))
    for (const s of ["random", "time_based"]) texts.push(splitMethodName(s))
    texts.push(...TRAINING_STEP_NAMES)
    expect(texts.length).toBeGreaterThan(50)
    // 괄호 안 영어 병기(사람 12-07)와 규제 이름 L2 · 지표 이름 F1 만 빼고 본다. 병기 없는 영어는 그대로 걸린다.
    const bare = (t: string) => t.replace(/\([A-Za-z][A-Za-z0-9_ ²-]*\)/g, "").replace(/\b(L2|F1)\b/g, "")
    expect(texts.filter((t) => LATIN.test(bare(t)))).toEqual([])
    for (const table of Object.values(PARAM_NAME_TABLE)) for (const h of Object.values(table)) expect(h.label).toMatch(/^[^(]*[가-힣][^(]* \([A-Za-z][A-Za-z0-9_]*\)$/)
    expect(texts.filter((t) => t.trim() === "")).toEqual([])
  })

  it("문제 종류 넷 · 나눔 방식 둘 · 단계 일곱 이름", () => {
    expect(["binary_classification", "multiclass_classification", "regression", "clustering"].map(problemName)).toEqual([
      "이진 분류", "다중 분류", "회귀", "군집",
    ])
    expect(["random", "time_based"].map(splitMethodName)).toEqual(["무작위 (Random)", "시간 순 (Time-based)"])
    expect(TRAINING_STEP_NAMES).toEqual([
      "모델 고르기", "데이터 올리기", "열 뜻 잇기", "데이터 검사", "자동 전처리", "학습 실행", "결과 확인",
    ])
  })

  it("자료 형식 이름은 한글이고 모르는 형식은 영어를 내지 않는다", () => {
    expect(["float", "int", "string", "bool"].map(dtypeName)).toEqual(["실수", "정수", "글자", "참 · 거짓"])
    expect(dtypeName("toString")).toBe("이름표 없는 형식")
    expect(LATIN.test(dtypeName("new_type"))).toBe(false)
  })

  it("0 ~ 1 눈금 지표는 넷, 회귀 지표는 아니다", () => {
    expect(ENGINE_METRICS.filter(isRatioMetric)).toEqual(["accuracy", "f1", "roc_auc", "f1_macro"])
  })
})

describe("학습 방법 이름", () => {
  it("엔진 네 방법을 한글 · 고유명사로 보이고 모르는 것은 영어를 내지 않는다", () => {
    expect(["catboost", "xgboost", "lightgbm", "random_forest"].map(algorithmName)).toEqual(["CatBoost", "XGBoost", "LightGBM", "랜덤 포레스트"])
    expect(algorithmName("toString")).toBe("이름표 없는 방법")
    expect(LATIN.test(algorithmName("new_algo"))).toBe(false)
  })
})
