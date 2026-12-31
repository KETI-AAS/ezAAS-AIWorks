// 서버 전용. 「추론 가능」 판정 — develop lib/inference/readiness.ts 의 registeredEntryFor 갈래만 옮겼다.
// 등록 서비스 행(getRegistration) + DeployEngine GET /model-versions/{v}/input-contract. registry-data · 개발용 AAS 시드에 닿지 않는다.
// 까닭 글은 develop lib/inference/deploy-engine/read-contract.ts 의 같은 문장을 따랐다. 확인 필요 판의 결정 뒤 글(reviewNotice)은 옮기지 않았다.
import type { InferenceEntry } from "@/lib/data-source/contract"
import type { CatalogModel } from "@/lib/registry/catalog-types"
import { prepFailureWord } from "@/lib/register/code-words"
import { getRegistration } from "@/lib/registry/registrations"

import { engineGet } from "./engine-get"

const NEEDS_REVIEW_REASON = "관리자 승인이 필요한 파일이 있습니다 — 승인되면 추론할 수 있습니다."

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const codeOf = (error: unknown): string | null => (typeof rec(error)?.code === "string" ? (rec(error)!.code as string) : null)

const noContract = (detail: string): InferenceEntry => ({ state: "no_contract", missing: 1, source: "engine", detail })
const cannotRead = (why: string): InferenceEntry => noContract(`AI 엔진에서 입력 명세를 읽지 못했다(${why}).`)

/** 엔진이 「준비됨」 이 아닌 판정을 줄 때의 한 줄. 판정 낱말(영어)은 화면에 내지 않는다. */
export const NOT_READY_REASON = "AI 엔진이 아직 이 모델의 추론 준비가 끝났다고 알려 주지 않았다."
const notReadyReason = (_state: unknown): string => NOT_READY_REASON
const NO_FEATURES = "AI 엔진 명세에 입력 칸이 없다."
const unknownModality = (_m: unknown): string => "아직 지원하지 않는 입력 종류다."

/** 명세가 아직 준비되지 않은 까닭 한 줄(판 상태에서). */
function notPreparedReason(version: Record<string, unknown> | null): string {
  const prepare = rec(version?.prepare)
  const readiness = rec(version?.readiness)
  if (!prepare && !readiness) return "모델 올리기를 하지 않은 버전입니다."
  if (prepare && (prepare.status === "queued" || prepare.status === "running")) return "모델 올리기가 진행 중이다."
  if (prepare && prepare.status === "failed") {
    const code = codeOf(prepare.error)
    if (code === "prep.needs_review") return NEEDS_REVIEW_REASON
    // 아는 실패 코드는 우리말 낱말로, 모르면 코드 없이 일반 문장으로.
    const word = prepFailureWord(code)
    return word ? `모델 올리기에 실패했어요 — ${word}.` : "모델 올리기에 실패했어요."
  }
  if (readiness && readiness.state !== "ready") return notReadyReason(readiness.state)
  return "AI 엔진이 입력 명세를 아직 주지 않는다."
}

async function readEngine(path: string): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; detail: string }> {
  const r = await engineGet("engine", path)
  if (!r) return { ok: false, detail: "연결하지 못함" }
  const body = rec(r.body)
  if (r.status !== 200) {
    return { ok: false, detail: `응답 ${r.status}` }
  }
  return body ? { ok: true, body } : { ok: false, detail: "응답을 읽을 수 없음" }
}

/** 모델 버전 번호(reg-N 의 N) 하나의 추론 가능 판정. 등록 행이 없거나 등록 서비스에 닿지 못하면 연결 안 됨. */
export async function inferenceEntryOf(versionId: number): Promise<InferenceEntry> {
  const reg = await getRegistration(versionId)
  if (reg.kind !== "ok") return { state: "no_binding" }
  const v = reg.item.ai_model_version_id
  const base = `/model-versions/${v}`
  const spec = await readEngine(`${base}/input-contract`)
  if (!spec.ok) return cannotRead(spec.detail)
  if (spec.body.prepared !== true) {
    const version = await readEngine(base)
    return version.ok ? noContract(notPreparedReason(version.body)) : cannotRead(version.detail)
  }
  if (spec.body.modality === "tabular") {
    const features = Array.isArray(spec.body.features) ? spec.body.features : []
    return features.length === 0 ? noContract(NO_FEATURES) : { state: "ready" }
  }
  if (spec.body.modality === "image" || spec.body.modality === "audio") return { state: "ready" }
  return noContract(unknownModality(spec.body.modality))
}

/**
 * 목록 줄 하나의 추론 가능 판정 — 목록이 이미 싣고 온 칸(pair · serving · model_file · 입력 칸)만 본다. 모델마다 따로 부르지 않는다.
 * 상세(inferenceEntryOf)와 같은 갈래: 등록된 짝이 없으면 연결 안 됨, 서빙 판정이 ready 가 아니면 아직, ready 이면 입력 종류로 가른다.
 * 목록은 모델 파일이 없는 줄도 싣는다 — 파일이 없으면 올리기가 끝나지 않은 것이라 준비 안 됨으로 둔다.
 */
export function listInferenceEntry(m: CatalogModel): InferenceEntry {
  if (m.pair === null) return { state: "no_binding" }
  if (m.serving === null) return noContract("AI 엔진 서빙 명세가 아직 없다.")
  if (m.serving.readiness_state !== "ready") return noContract(notReadyReason(m.serving.readiness_state))
  if (m.model_file == null) return noContract("모델 파일이 없다.")
  if (m.serving.modality === "tabular") return (m.input_fields ?? []).length + m.input_features.length === 0 ? noContract(NO_FEATURES) : { state: "ready" }
  if (m.serving.modality === "image" || m.serving.modality === "audio") return { state: "ready" }
  return noContract(unknownModality(m.serving.modality))
}
