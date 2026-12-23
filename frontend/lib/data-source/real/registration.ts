// 서버 전용. 등록 결과 주소(/register/result/<판 번호>)가 읽는 실제 자료 — 등록 서비스의 등록 행 + 엔진의 모델 판 상태 + 대신한 판.
// 등록 직후 화면이 쓰는 꼴(RegistrationView)을 같은 부품이 그리도록 다시 만든다. 새 표 · 새 저장은 없다.
// 행에 없는 값(공개 범위 · 등록 요청의 응답에만 있던 값)은 지어내지 않고 비운다. 닿지 못하면 닿지 못했다고 말한다.
import type { Loaded, Readiness, RegistrationLookup, RegistrationView } from "@/lib/data-source/contract"
import type { PrepareLookup } from "@/lib/register/result-from-row"
import { registeredFromRow } from "@/lib/register/result-from-row"
import { getSupersededBy } from "@/lib/registry/catalog"
import { parseRow } from "@/lib/registry/registrations"

import { engineGet } from "./engine-get"
import { ok } from "./shared"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

const note = (text: string): Loaded<RegistrationLookup> => ok({ view: null, note: text })

/** 엔진의 판정(readiness). 꼴이 다르면 null — 지어내지 않는다. */
function readinessOf(v: unknown): Readiness | null {
  const r = rec(v)
  if (!r || typeof r.state !== "string") return null
  const missing = Array.isArray(r.missing) ? r.missing.flatMap((m) => (rec(m) && typeof rec(m)!.what === "string" && typeof rec(m)!.fill === "string" ? [{ what: rec(m)!.what as string, fill: rec(m)!.fill as string }] : [])) : null
  return { state: r.state, missing, conflicts: rec(r.conflicts) as Readiness["conflicts"] }
}

/** 엔진 GET /model-versions/{판}: 올리기 잡(prepare) · 판정. 닿지 못하면 null. 엔진이 이 판을 모르면(404) 잡 없음으로 본다. */
async function readVersion(versionId: number): Promise<{ lookup: PrepareLookup; readiness: Readiness | null }> {
  const r = await engineGet("engine", `/model-versions/${versionId}`)
  if (!r) return { lookup: null, readiness: null }
  if (r.status === 404) return { lookup: { prepare: null }, readiness: null }
  const body = rec(r.body)
  if (r.status !== 200 || !body) return { lookup: null, readiness: null }
  const p = rec(body.prepare)
  const prepare = p && typeof p.job_id === "number" && typeof p.status === "string" ? { job_id: p.job_id, status: p.status, error: p.error ?? null } : null
  return { lookup: { prepare }, readiness: readinessOf(body.readiness) }
}

export async function realRegistration(versionId: number): Promise<Loaded<RegistrationLookup>> {
  const reg = await engineGet("registry", `/model-registrations/${encodeURIComponent(String(versionId))}`)
  if (!reg) return note("등록 서버에 닿지 못했어요. 잠시 뒤 다시 열어 주세요.")
  if (reg.status === 404) return note("이 번호의 등록은 없어요. 지워졌거나 아직 등록되지 않았을 수 있어요.")
  const row = reg.status === 200 ? parseRow(reg.body) : null
  if (!row) return note("등록 서버의 답을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.")

  const [engine, later] = await Promise.all([readVersion(row.ai_model_version_id), getSupersededBy(row.ai_model_version_id)])
  const view: RegistrationView = {
    registered: registeredFromRow(row, engine.lookup),
    modelName: row.name,
    readiness: engine.readiness,
    visibility: null,
    supersedes: null,
    supersededBy: later.kind === "ok" ? later.data : null,
    trainingDataset: rec(reg.body)?.training_dataset ?? null,
    note: engine.lookup === null ? "AI 엔진에서 추론 준비 상태를 읽지 못했어요. 등록한 내용만 보여요." : null,
  }
  return ok({ view, note: null })
}
