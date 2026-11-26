import { expect, type APIRequestContext } from "@playwright/test"

// 학습 e2e 가 넣을 알고리즘 · 설정 · 기대 프레임워크를 시험 스택의 짝 계약에서 읽는다(박아 둔 catboost 대신 — 관제 11-26 (바)).
// 데이터셋을 만든 빌드의 모델 판(build_ai_model_version_id) → 그 판의 학습 계약. E2E_TRAIN_VERSION_ID 를 주면 그 판을 쓴다.
// 계약이 학습 못 함이거나 분류가 아니면 시험 자료 조건이 맞지 않는 것이라 분명한 글로 멈춘다(단언을 느슨하게 하지 않는다).

export type TrainPlan = {
  versionId: number
  algorithm: string
  framework: string
  hyperparameters: Record<string, number | string>
  target: string
  problemType: string
}

// 학습 시간을 짧게: 반복 수 꼴의 정수 설정은 기본값과 100 가운데 작은 값(계약 범위 안).
const ITERATION_LIKE = /^(iterations|n_estimators|num_boost_round|max_iter|epochs)$/

export async function trainPlanFor(request: APIRequestContext, datasetId: string): Promise<TrainPlan> {
  let versionId = Number(process.env.E2E_TRAIN_VERSION_ID?.trim() || NaN)
  if (!Number.isInteger(versionId) || versionId <= 0) {
    const list = await (await request.get("/api/de/ai-ready-datasets?limit=200")).json()
    const row = (list.items as { ai_ready_dataset_id: number; build_ai_model_version_id?: number | null }[]).find(
      (r) => r.ai_ready_dataset_id === Number(datasetId),
    )
    expect(row?.build_ai_model_version_id, `데이터셋 ${datasetId} 를 만든 빌드의 모델 판이 없다 — E2E_TRAIN_VERSION_ID 로 준다`).toBeTruthy()
    versionId = Number(row!.build_ai_model_version_id)
  }
  const res = await request.get(`/api/de/model-versions/${versionId}/train-contract`)
  expect(res.status()).toBe(200)
  const c = await res.json()
  expect(c.trainable, `판 ${versionId} 의 학습 계약이 학습 못 함(${c.reason}) — 시험 자료 조건`).toBe(true)
  expect(String(c.problem_type), `판 ${versionId} 는 분류가 아니다(${c.problem_type}) — 이 시험은 f1 문턱으로 본다`).toMatch(/classification/)
  const hyperparameters: Record<string, number | string> = {}
  for (const p of c.params as { name: string; type: string; default: number | string; maximum?: number | null }[]) {
    let v = p.default
    if (p.type === "int" && ITERATION_LIKE.test(p.name) && typeof v === "number") v = Math.min(v, 100)
    hyperparameters[p.name] = v
  }
  return {
    versionId,
    algorithm: String(c.algorithm),
    framework: String(c.framework ?? c.algorithm),
    hyperparameters,
    target: process.env.E2E_TRAIN_TARGET?.trim() || String(c.target?.name ?? "Machine failure"),
    problemType: String(c.problem_type),
  }
}
