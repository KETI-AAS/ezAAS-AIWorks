/** 「학습 결과 등록」 단추의 상태. 판단하는 곳은 registerView 한 함수이고, 모르는 값이면 켜지 않는다. 순수 함수. */
import type { TrainRegisterDraft, TrainRunSnapshot } from "@/lib/data-source/contract"

import { isTerminal } from "./run-view"

// 엔진 프레임워크 낱말 → 화면 이름
const FRAMEWORKS: Record<string, string> = {
  sklearn: "scikit-learn", xgboost: "XGBoost", lightgbm: "LightGBM", catboost: "CatBoost",
  pytorch: "PyTorch", onnx: "ONNX", tensorflow: "TensorFlow", keras: "Keras",
}

export type RegisterKind = "running" | "no_result" | "ready" | "not_set" | "below_threshold" | "linked" | "no_candidate" | "blocked"

export type RegisterView =
  | { kind: "ready" | "not_set"; draft: TrainRegisterDraft; note: string | null }
  | { kind: "linked"; versionId: number; note: string }
  | { kind: "running" | "no_result" | "below_threshold" | "no_candidate" | "blocked"; note: string }

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
const absent = (v: unknown) => v === null || v === undefined

/** 새 모델 이름 · 종류. 옮길 수 없으면 null. */
export function registerDraft(algorithm: unknown, problem: unknown, jobId: unknown): TrainRegisterDraft | null {
  if (typeof algorithm !== "string" || !algorithm.trim() || !isId(jobId)) return null
  const code = algorithm.trim()
  const name = `${Object.hasOwn(FRAMEWORKS, code) ? FRAMEWORKS[code] : code} 학습 ${jobId}`
  if (problem === "binary_classification" || problem === "multiclass_classification") return { name, taskType: "Classification" }
  if (problem === "regression") return { name, taskType: "Regression" }
  return null
}

export function registerView(s: TrainRunSnapshot): RegisterView {
  const result = s.report?.result
  if (!s.report || !result) {
    return isTerminal(s.job.status)
      ? { kind: "no_result", note: "이 학습에는 결과가 기록되지 않았어요." }
      : { kind: "running", note: "학습이 끝나면 여기에서 등록할 수 있어요." }
  }
  const link = result.produced_model_version_id
  if (isId(link)) return { kind: "linked", versionId: link, note: `등록했어요 — 모델 버전 ${link}` }
  if (!absent(link)) return { kind: "blocked", note: "만든 모델 버전 값을 읽을 수 없어 등록할 수 없어요." }
  const bundle = result.bundle_storage_object_id
  const aasx = result.aasx_storage_object_id
  if (absent(bundle) && absent(aasx)) return { kind: "no_candidate", note: "이 학습에는 등록할 모델 묶음이 없어요." }
  if (!isId(bundle) || !isId(aasx)) return { kind: "blocked", note: "모델 묶음과 AASX 가운데 한쪽만 있어 등록할 수 없어요." }
  const verdict = result.validation_verdict
  if (verdict === "below_threshold") return { kind: "below_threshold", note: "합격 기준에 못 미쳐 등록하지 않았어요." }
  if (verdict !== "passed" && verdict !== "not_set") return { kind: "blocked", note: "합격 여부를 알 수 없어 등록할 수 없어요." }
  const draft = registerDraft(s.report.recipe.algorithm, s.report.recipe.problem_type, s.report.run.train_run_id)
  if (draft === null) return { kind: "blocked", note: "이 학습의 알고리즘 · 문제 종류를 모델 이름 · 종류로 옮길 수 없어요." }
  return verdict === "passed"
    ? { kind: "ready", draft, note: null }
    : { kind: "not_set", draft, note: "합격 기준 없이 학습했어요. 숫자를 보고 직접 판단해 주세요." }
}
