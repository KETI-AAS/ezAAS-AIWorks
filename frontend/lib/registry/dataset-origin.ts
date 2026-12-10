// 순수 함수. 데이터셋 줄의 출처(0297 · walk 발견 p) — 학습 결과 등록은 새 데이터셋 줄을 만들고 화면 이름 · 제목은 원래 줄과 같아져,
// 목록 · 상세 · 쌍에서 줄마다 「올린 데이터」 인지 「학습 데이터(학습 N · 모델)」 인지 보인다. 서비스의 kind 낱말(uploaded · trained)은
// 화면에 그대로 내지 않고 이 표를 거친다(오류 패턴 1). 모르는 kind 는 표시하지 않는다(지어내지 않는다).
import { datasetEntryId, modelEntryId } from "@/lib/registry/catalog-ids"
import type { CatalogDatasetOrigin } from "@/lib/registry/catalog-types"
import type { DatasetOrigin } from "@/lib/registry-data"

/** 배지 글(한국어 + 영어 병기 · 12-07 규칙). */
export const ORIGIN_LABEL = {
  uploaded: "올린 데이터 (Uploaded)",
  trained: "학습 데이터 (Trained)",
} as const

/** 지운 모델의 학습 줄에서 모델 이름 자리. */
export const DELETED_MODEL = "지운 모델"

/** 학습 번호를 몇 개까지 늘어놓나 — 넘으면 「외 n」. */
const MAX_RUNS_SHOWN = 3

/** 서비스 응답 → 화면 꼴. 칸이 없거나(옛 서비스) 모르는 kind 면 undefined(배지 없음). */
export function toDatasetOrigin(o: CatalogDatasetOrigin | null | undefined): DatasetOrigin | undefined {
  if (!o || typeof o !== "object") return undefined
  if (o.kind === "uploaded") return { kind: "uploaded" }
  if (o.kind !== "trained" || !Array.isArray(o.runs) || o.runs.length === 0) return undefined
  return {
    kind: "trained",
    runs: o.runs.map((r) => ({
      runId: r.train_run_id,
      modelEntryId: r.ai_model_version_id !== null && r.ai_model_version_id !== undefined ? modelEntryId(r.ai_model_version_id) : null,
      modelName: typeof r.model_name === "string" && r.model_name.trim() !== "" ? r.model_name : null,
    })),
    sourceDatasetId: typeof o.source_dataset_id === "number" ? datasetEntryId(o.source_dataset_id) : null,
  }
}

/** 「학습 3」 · 「학습 3 · 4」 · 「학습 3 · 4 · 5 외 2」. */
export function trainRunsText(runs: { runId: number }[]): string {
  const ids = runs.map((r) => r.runId)
  const head = ids.slice(0, MAX_RUNS_SHOWN).join(" · ")
  const rest = ids.length - MAX_RUNS_SHOWN
  return `학습 ${head}${rest > 0 ? ` 외 ${rest}` : ""}`
}

/**
 * 배지 뒤 한 줄(학습 데이터만): 학습 하나면 「학습 3 · 모델 이름」(지운 모델은 「지운 모델」), 여럿이면 「학습 3 · 4 · 모델 2개」.
 * 올린 데이터는 null.
 */
export function originDetailText(origin: DatasetOrigin): string | null {
  if (origin.kind !== "trained") return null
  const runs = trainRunsText(origin.runs)
  if (origin.runs.length === 1) return `${runs} · ${origin.runs[0].modelName ?? DELETED_MODEL}`
  const models = new Set(origin.runs.map((r) => r.modelEntryId ?? `run-${r.runId}`)).size
  return `${runs} · 모델 ${models}개`
}

/** 배지 한 줄 전체(글만 받는 자리 · title 속성): 「학습 데이터 (Trained) · 학습 3 · 모델 이름」 · 「올린 데이터 (Uploaded)」. */
export function originLineText(origin: DatasetOrigin): string {
  const detail = originDetailText(origin)
  return detail ? `${ORIGIN_LABEL[origin.kind]} · ${detail}` : ORIGIN_LABEL[origin.kind]
}

/** 데이터셋 상세의 설명 한 줄(우리말). */
export function originSentence(origin: DatasetOrigin): string {
  if (origin.kind === "uploaded") return "사람이 등록하며 올린 데이터입니다."
  return `${trainRunsText(origin.runs)} 결과를 등록하며 생긴 데이터입니다. 같은 이름의 원본 데이터와 다른 줄입니다.`
}
