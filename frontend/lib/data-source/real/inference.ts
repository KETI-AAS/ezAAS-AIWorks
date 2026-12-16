// 서버 전용. 「추론 가능」 판정 — develop lib/inference/readiness.ts 의 registeredEntryFor 갈래만 옮겼다.
// 등록 서비스 행(getRegistration) + DeployEngine GET /model-versions/{v}/input-contract. registry-data · 개발용 AAS 시드에 닿지 않는다.
// 까닭 글은 develop lib/inference/deploy-engine/read-contract.ts 의 같은 문장을 따랐다. 확인 필요 판의 결정 뒤 글(reviewNotice)은 옮기지 않았다.
import type { InferenceEntry } from "@/lib/data-source/contract"
import { getRegistration } from "@/lib/registry/registrations"

import { engineGet } from "./engine-get"

const NEEDS_REVIEW_REASON = "관리자 승인이 필요한 파일이 있습니다 — 승인되면 추론할 수 있습니다."

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const codeOf = (error: unknown): string | null => (typeof rec(error)?.code === "string" ? (rec(error)!.code as string) : null)

const noContract = (detail: string): InferenceEntry => ({ state: "no_contract", missing: 1, source: "engine", detail })
const cannotRead = (why: string): InferenceEntry => noContract(`AI 엔진에서 입력 명세를 읽지 못했다(${why}).`)

/** 명세가 아직 준비되지 않은 까닭 한 줄(판 상태에서). */
function notPreparedReason(version: Record<string, unknown> | null): string {
  const prepare = rec(version?.prepare)
  const readiness = rec(version?.readiness)
  if (!prepare && !readiness) return "모델 올리기를 하지 않은 버전입니다."
  if (prepare && (prepare.status === "queued" || prepare.status === "running")) return `모델 올리기가 진행 중이다(상태 ${String(prepare.status)}).`
  if (prepare && prepare.status === "failed") {
    const code = codeOf(prepare.error)
    return code === "prep.needs_review" ? NEEDS_REVIEW_REASON : `모델 올리기가 실패했다.${code ? ` ${code}` : ""}`
  }
  if (readiness && readiness.state !== "ready") return `판정 ${String(readiness.state)} — 추론은 ready 만 받는다.`
  return "AI 엔진이 입력 명세를 아직 주지 않는다."
}

async function readEngine(path: string): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; detail: string }> {
  const r = await engineGet("engine", path)
  if (!r) return { ok: false, detail: "상태 연결 실패" }
  const body = rec(r.body)
  if (r.status !== 200) {
    const code = rec(rec(r.body)?.error)?.code
    return { ok: false, detail: `상태 ${r.status}${typeof code === "string" ? `, 코드 ${code}` : ""}` }
  }
  return body ? { ok: true, body } : { ok: false, detail: "상태 JSON 아님" }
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
    return features.length === 0 ? noContract("AI 엔진 명세에 입력 칸이 없다.") : { state: "ready" }
  }
  if (spec.body.modality === "image" || spec.body.modality === "audio") return { state: "ready" }
  return noContract(`모르는 입력 종류: ${String(spec.body.modality)}`)
}
