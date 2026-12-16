/**
 * 찾아보기 · 상세 · 관리 화면의 견본 전용 값. sample.ts 만 import 한다.
 * 견본 모듈에 없는 갈래(준비 안 된 모델 등)를 화면에서 볼 수 있게 여기서만 지어낸다.
 */
import { decidedRow, reviewRefusal } from "@/lib/works/admin-review"
import { datasetNameFields } from "@/lib/works/dataset-name"

import type { AdminJob, AdminPageData, AdminRow, Dataset, InferenceEntry, ReviewDecision, ReviewResult, SourceFields, StoredFile } from "./contract"

/** 견본의 산업 분야는 진짜 값이다(「기타」 포함). */
export const SAMPLE_FIELDS: SourceFields = { industry: true }

/** 저장된 이름이 따로 있는 견본 줄. 견본 이름은 등록할 때 적은 제목 자리로 간다. */
const STORED_NAMES: Record<string, string> = {
  "sensor-logs": "urn:sample:dataset:sensor-logs",
}

export function sampleDatasetName(d: { id: string; name: string }): Pick<Dataset, "name" | "aasName"> {
  const stored = STORED_NAMES[d.id]
  return stored ? datasetNameFields(stored, d.name) : { name: d.name }
}

const NOT_READY: Record<string, InferenceEntry> = {
  "surface-defect-classifier": { state: "no_contract", missing: 2, source: "aas" },
}

export function sampleInference(modelId: string): InferenceEntry {
  return NOT_READY[modelId] ?? { state: "ready" }
}

const FILES: StoredFile[] = [
  { name: "sample-detector.onnx", bucket: "sample-models", key: "yolov8-car-inspection/sample-detector.onnx", sizeBytes: 45_298_483, createdAt: "2024-03-12", usedBy: ["yolov8-car-inspection"] },
  { name: "sample-labels.json", bucket: "sample-models", key: "yolov8-car-inspection/sample-labels.json", sizeBytes: 2_118, createdAt: "2024-03-12", usedBy: ["yolov8-car-inspection"] },
]

/** 그 자산이 쓰는 견본 파일. 하나도 없으면 null — 칸을 그리지 않는다. */
export function sampleFiles(assetId: string): StoredFile[] | null {
  const own = FILES.filter((f) => f.usedBy.includes(assetId))
  return own.length ? own : null
}

const JOBS: AdminJob[] = [
  { id: "sample-job-3", kind: "train", status: "running", target: "sample-train-run", requestedAt: "2024-03-20" },
  { id: "sample-job-2", kind: "inference", status: "succeeded", target: "sample-batch-run", requestedAt: "2024-03-18" },
  { id: "sample-job-1", kind: "prep", status: "failed", target: "sample-check-run", requestedAt: "2024-03-15" },
]

/** 견본에서 내린 승인 · 거절. 서버 프로세스 메모리에만 있다. */
const decisions = new Map<string, ReviewDecision>()

export function sampleAdmin(rows: AdminRow[]): AdminPageData {
  return {
    rows: rows.map((row) => {
      const decision = decisions.get(row.id)
      return decision ? decidedRow(row, decision) : row
    }),
    note: "견본 · 서버 다시 켜면 되돌아감",
    jobs: JOBS,
    files: FILES,
  }
}

export function sampleReview(rows: AdminRow[], rowId: string, decision: ReviewDecision): ReviewResult {
  const row = sampleAdmin(rows).rows.find((r) => r.id === rowId)
  const refusal = reviewRefusal(row, decision)
  if (refusal) return { ok: false, message: refusal }
  decisions.set(rowId, decision.kind === "approve" ? { kind: "approve" } : { kind: "reject", reason: decision.reason })
  return { ok: true }
}
