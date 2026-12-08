// 서버 전용. 등록 서비스의 읽기 경로 셋을 부른다. 닿지 못하거나 꼴이 틀리면 지어내지 않고 unreachable / error 로 답한다.
import { deDevActorUserId } from "@/lib/de/config"

import { parseTrainingDataset, type TrainingDatasetInfo } from "@/lib/register/training-dataset-line"

import { registryModelRegistryUrl } from "./model-registry-config"

export type RegistrationDataset = {
  ai_dataset_id: number
  name: string
  product_aas_identifier: string | null
  undecided: boolean
  current_aid_version_id: number | null
  current_version: string | null
}
export type RegistrationRow = {
  ai_model_version_id: number
  ai_model_id: number
  name: string
  task_type: string | null
  created_at: string
  aas_composition_id: number
  aas_identifier: string | null
  aas_version_label: string | null
  dataset: RegistrationDataset
  // 처음 등록 때 서비스가 행에 남긴 AASX 출처 셋(카드 0161). 옛 행에는 없다(없음 · null 모두 「남기지 않았다」).
  aasx_source?: "hub" | "mirror" | "mirror+hub" | "upload" | null
  aasx_sha256?: string | null
  hub_attachments?: { packed: number; unmatched: number; unmatched_reasons?: Record<string, number> } | null
  hub_attachment_names?: string[] | null
  // 학습으로 생긴 뒤 판(0171). 한 건 읽기에서 뒤 판 번호를 물으면 ai_model_version_id 는 물은 번호, registered_version_id 는 등록한 판(첫 판), later_version 은 true.
  // 목록 행(첫 판)의 later_versions 는 그 모델의 뒤 판 번호들. 옛 서비스 응답에는 없다.
  registered_version_id?: number
  later_version?: boolean
  later_versions?: number[]
  // 등록 때 올린 데이터셋 파일이 학습 데이터셋으로 이어졌는지(0245). 옛 행에는 없다(없음 · null = 줄 없음). 모르는 꼴은 null.
  training_dataset?: TrainingDatasetInfo | null
}

export type RegistrationsResult =
  | { kind: "ok"; items: RegistrationRow[] }
  | { kind: "unreachable" }
  | { kind: "error"; code: string; message: string }
export type RegistrationResult =
  | { kind: "ok"; item: RegistrationRow }
  | { kind: "not_found" }
  | { kind: "unreachable" }
  | { kind: "error"; code: string; message: string }

export type ReferenceInputResult =
  | { kind: "ready"; rows: unknown[]; expected?: unknown[] }
  | { kind: "missing" }
  | { kind: "unreadable"; reason: string }
  | { kind: "not_found" }
  | { kind: "timeout"; seconds: number }
  | { kind: "unreachable" }
  | { kind: "error"; code: string; message: string }

// 기준 입력을 기다리는 상한. 등록 서비스 범위 읽기 상한 약 2초보다 길게 — 보통은 등록 서비스가 까닭 낱말을 먼저 준다.
export const REFERENCE_TIMEOUT_MS = 5000

const bad = (what: string) => ({ kind: "error" as const, code: "registrations.bad_shape", message: `등록 서버가 올바르지 않은 응답을 보냈습니다: ${what}` })

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string"
const isNumOrNull = (v: unknown): v is number | null => v === null || isNum(v)

const SOURCES = ["hub", "mirror", "mirror+hub", "upload"] as const
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0

/** 출처 셋은 있으면 읽고 모르는 꼴은 「없음」 으로 둔다 — 옛 행 · 이상한 값으로 화면이 깨지지 않게(행 전체를 거절하지 않는다). */
function sourceFields(r: Record<string, unknown>): Pick<RegistrationRow, "aasx_source" | "aasx_sha256" | "hub_attachments" | "hub_attachment_names"> {
  const hub = r.hub_attachments as Record<string, unknown> | null | undefined
  const reasons = hub && typeof hub.unmatched_reasons === "object" && hub.unmatched_reasons ? (hub.unmatched_reasons as Record<string, unknown>) : null
  return {
    aasx_source: SOURCES.find((s) => s === r.aasx_source) ?? null,
    aasx_sha256: typeof r.aasx_sha256 === "string" ? r.aasx_sha256 : null,
    hub_attachments:
      hub && isCount(hub.packed) && isCount(hub.unmatched)
        ? {
            packed: hub.packed,
            unmatched: hub.unmatched,
            unmatched_reasons: Object.fromEntries(Object.entries(reasons ?? {}).filter(([, n]) => isCount(n))) as Record<string, number>,
          }
        : null,
    hub_attachment_names: Array.isArray(r.hub_attachment_names)
      ? r.hub_attachment_names.filter((n): n is string => typeof n === "string")
      : null,
  }
}

/** 뒤 판 칸은 있으면 읽고 모르는 꼴은 「없음」 으로 둔다(행 전체를 거절하지 않는다). */
function laterFields(r: Record<string, unknown>): Pick<RegistrationRow, "registered_version_id" | "later_version" | "later_versions"> {
  const isVersion = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0
  return {
    ...(isVersion(r.registered_version_id) ? { registered_version_id: r.registered_version_id } : {}),
    ...(typeof r.later_version === "boolean" ? { later_version: r.later_version } : {}),
    ...(Array.isArray(r.later_versions) ? { later_versions: r.later_versions.filter(isVersion) } : {}),
  }
}

export function parseRow(v: unknown): RegistrationRow | null {
  if (!v || typeof v !== "object") return null
  const r = v as Record<string, unknown>
  const d = r.dataset as Record<string, unknown> | null | undefined
  if (!d || typeof d !== "object") return null
  if (!isNum(r.ai_model_version_id) || !isNum(r.ai_model_id) || typeof r.name !== "string") return null
  if (!isStrOrNull(r.task_type) || typeof r.created_at !== "string") return null
  if (!isNum(r.aas_composition_id) || !isStrOrNull(r.aas_identifier) || !isStrOrNull(r.aas_version_label)) return null
  if (!isNum(d.ai_dataset_id) || typeof d.name !== "string" || typeof d.undecided !== "boolean") return null
  if (!isStrOrNull(d.product_aas_identifier) || !isNumOrNull(d.current_aid_version_id) || !isStrOrNull(d.current_version)) return null
  return {
    ai_model_version_id: r.ai_model_version_id,
    ai_model_id: r.ai_model_id,
    name: r.name,
    task_type: r.task_type,
    created_at: r.created_at,
    aas_composition_id: r.aas_composition_id,
    aas_identifier: r.aas_identifier,
    aas_version_label: r.aas_version_label,
    dataset: {
      ai_dataset_id: d.ai_dataset_id,
      name: d.name,
      product_aas_identifier: d.product_aas_identifier,
      undecided: d.undecided,
      current_aid_version_id: d.current_aid_version_id,
      current_version: d.current_version,
    },
    ...sourceFields(r),
    ...laterFields(r),
    ...(Object.hasOwn(r, "training_dataset") ? { training_dataset: parseTrainingDataset(r.training_dataset) } : {}),
  }
}

async function get(path: string, signal?: AbortSignal): Promise<{ status: number; body: unknown } | null> {
  const actor = deDevActorUserId()
  try {
    const res = await fetch(`${registryModelRegistryUrl()}${path}`, {
      cache: "no-store",
      signal,
      headers: actor ? { "X-Actor-User-Id": actor } : {},
    })
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // 본문이 JSON 이 아니면 상태만으로 다룬다.
    }
    return { status: res.status, body }
  } catch {
    return null
  }
}

function errorOf(status: number, body: unknown) {
  const e = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error
  return {
    kind: "error" as const,
    code: typeof e?.code === "string" ? e.code : `http.${status}`,
    message: typeof e?.message === "string" ? e.message : `등록 서버 오류(${status})`,
  }
}

export async function listRegistrations(limit?: number): Promise<RegistrationsResult> {
  const q = limit === undefined ? "" : `?limit=${encodeURIComponent(String(limit))}`
  const r = await get(`/model-registrations${q}`)
  if (!r) return { kind: "unreachable" }
  if (r.status !== 200) return errorOf(r.status, r.body)
  const items = (r.body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return bad("items 가 배열이 아니다")
  const rows: RegistrationRow[] = []
  for (const it of items) {
    const row = parseRow(it)
    if (!row) return bad("행 칸이 맞지 않다")
    rows.push(row)
  }
  return { kind: "ok", items: rows }
}

export async function getRegistration(versionId: number): Promise<RegistrationResult> {
  const r = await get(`/model-registrations/${encodeURIComponent(String(versionId))}`)
  if (!r) return { kind: "unreachable" }
  if (r.status === 404) return { kind: "not_found" }
  if (r.status !== 200) return errorOf(r.status, r.body)
  const row = parseRow(r.body)
  return row ? { kind: "ok", item: row } : bad("행 칸이 맞지 않다")
}

// 묶음의 기준 입력(reference/input.json). 없거나 못 읽는 것은 오류가 아니라 상태로 받는다.
export async function getReferenceInput(versionId: number): Promise<ReferenceInputResult> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), REFERENCE_TIMEOUT_MS)
  let r: Awaited<ReturnType<typeof get>>
  try {
    r = await get(`/model-registrations/${encodeURIComponent(String(versionId))}/reference-input`, ctl.signal)
  } finally {
    clearTimeout(timer)
  }
  // 머리글은 왔는데 본문을 읽다 상한에 걸려도(get 이 본문 없이 상태만 돌려줌) 꼴 틀림이 아니라 상한으로 가른다.
  if (ctl.signal.aborted) return { kind: "timeout", seconds: REFERENCE_TIMEOUT_MS / 1000 }
  if (!r) return { kind: "unreachable" }
  if (r.status === 404) return { kind: "not_found" }
  if (r.status !== 200) return errorOf(r.status, r.body)
  const b = r.body as { state?: unknown; rows?: unknown; reason?: unknown; expected?: unknown } | null
  if (!b || typeof b !== "object") return bad("기준 입력 본문이 객체가 아니다")
  if (b.state === "missing") return { kind: "missing" }
  if (b.state === "unreadable") return { kind: "unreadable", reason: typeof b.reason === "string" ? b.reason : "unknown" }
  // 기준 답(선택 · 0255)은 줄 수가 같은 배열일 때만 곁들인다. 아니면 없는 것으로.
  if (b.state === "ready")
    return Array.isArray(b.rows)
      ? { kind: "ready", rows: b.rows, ...(Array.isArray(b.expected) && b.expected.length === b.rows.length ? { expected: b.expected } : {}) }
      : bad("rows 가 배열이 아니다")
  return bad("state 를 알 수 없다")
}
