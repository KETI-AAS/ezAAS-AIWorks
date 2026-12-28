/** 학습 화면의 견본 값: 표 견본 모델 하나의 학습 계약과 저장해 둔 학습 기록. 전부 지어낸 것이다. */
import type { TrainModelInfo, TrainRegisterDraft, TrainRegistration, TrainReplay, TrainRunSnapshot } from "./contract"
import type { TrainRunView } from "@/lib/training/run-snapshot"

export const SAMPLE_TRAIN_MODEL_ID = "table-sample-full"
export const SAMPLE_TRAIN_FRAMEWORK = "CatBoost"
export const SAMPLE_RUN_ID = 12

const feature = (name: string, unit: string | null) => ({ name, dtype: "float", unit, train_min: null, train_max: null, allowed_values: null, is_required: true })

export const sampleTrainInfo: TrainModelInfo = {
  contract: {
    ai_model_version_id: 1,
    trainable: true,
    reason: null,
    algorithm: "catboost",
    framework: "catboost",
    problem_type: "regression",
    features: [feature("sample_temp", "°C"), feature("sample_speed", "rpm"), feature("sample_load", null)],
    target: { name: "sample_wear", dtype: "float", labels: null },
    params: [
      { name: "iterations", type: "int", default: 500, minimum: 10, maximum: 5000 },
      { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
      { name: "learning_rate", type: "float", default: 0.1, minimum: 0.001, maximum: 1 },
    ],
    provenance: "sample",
  },
  aasCompositionId: 1,
  datasets: [
    { ai_ready_dataset_id: 7, dataset_build_id: 3, name: "예시 학습 데이터", version: "1", format: "csv", record_count: 480, column_count: 4, size_bytes: 20480, created_at: "2026-01-05T09:00:00+09:00" },
  ],
  metrics: [
    { name: "rmse", higher_is_better: false },
    { name: "r2", higher_is_better: true },
  ],
  aasParams: { iterations: "300" },
}

const NOTE = "예시 기록 — 실제로 학습한 값이 아니에요."

const frame = (status: string, processed: number | null, logs: string[]): TrainRunView => ({
  jobId: SAMPLE_RUN_ID,
  job: { job_id: SAMPLE_RUN_ID, status, processed, total: processed === null ? null : 300, provenance: status === "succeeded" ? "sample" : null },
  logs,
  // 견본은 줄을 글로만 갖는다(시각 · 출처가 없다) — 실제 포트와 같은 칸 이름을 맞추려고 비워 둔다.
  logLines: undefined,
  report: null,
  datasetName: null,
  trainRows: null,
  testRows: null,
  createdBy: null,
  note: NOTE,
})

const half = ["예시 출력 — 데이터를 나눴어요", "예시 출력 — 반복 120 / 300"]
const full = [...half, "예시 출력 — 반복 300 / 300"]

const finished: TrainRunView = {
  ...frame("succeeded", 300, [...full, "예시 출력 — 결과를 적었어요"]),
  trainRows: 336,
  testRows: 96,
  createdBy: "sample-user@example.com",
  report: {
    run: { train_run_id: SAMPLE_RUN_ID },
    recipe: { algorithm: "catboost", problem_type: "regression" },
    result: {
      validation_verdict: "not_set",
      primary_metric_name: "rmse",
      primary_metric_value: 0.412,
      metrics: { rmse: 0.412, r2: 0.87 },
      produced_model_version_id: null,
      bundle_storage_object_id: 11,
      aasx_storage_object_id: 12,
    },
    model_file: null,
    events: [],
    container: null,
    log: null,
  },
}

export const sampleTrainReplay: TrainReplay = {
  frames: [frame("queued", null, []), frame("running", 120, half), frame("running", 300, full), finished],
  canceled: frame("canceled", null, half),
}

/** 다시 보기 쪽이 여는 예시 기록. */
export const sampleTrainRun = (id: string): TrainRunSnapshot | null =>
  id === String(SAMPLE_RUN_ID) ? { ...finished, datasetName: sampleTrainInfo.datasets[0].name } : null

// 등록 흉내: 서버 메모리에만 적는다. 다시 켜면 없어진다.
const registered = new Map<number, number>()

export function sampleTrainRegister(jobId: number, draft: TrainRegisterDraft): TrainRegistration | null {
  if (jobId !== SAMPLE_RUN_ID || !draft.name.trim()) return null
  const before = registered.get(jobId)
  if (before !== undefined) return { result: { ai_model_version_id: before, state: "already" }, sample: true }
  const version = 1000 + jobId
  registered.set(jobId, version)
  return { result: { ai_model_version_id: version, state: "created" }, sample: true }
}
