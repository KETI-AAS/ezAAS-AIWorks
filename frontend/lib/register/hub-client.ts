// 브라우저에서 부른다. 같은 출처의 /api/hub-instances 중계만 부른다(등록 서비스가 Hub 동기화 표를 읽기만 한다).
// 오류는 서비스가 준 코드와 문구를 그대로 둔다. 응답 꼴이 틀리면 지어내지 않고 오류로 답한다.
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { RegResult } from "@/lib/register/client"

export type HubItem = {
  instance_key: number
  name: string
  aas_identifier: string | null
  aas_id_short: string | null
  asset_id: string | null
  platform: string
  updated_at: string | null
  contains: string[]
  submodel_count: number | null
  status: string | null
  deleted: boolean
  /** 명판에 URIOfTheProduct 값이 없어 마지막 「등록」 에서 거절될 줄(서비스가 등록과 같은 찾기로 셈). 옛 응답에는 없다. */
  product_uri_missing?: boolean
  /** Hub 에 올린 사람의 로그인(대개 메일). 없거나 서비스가 못 읽으면 null. 옛 응답에는 없다. */
  uploader_login?: string | null
}
export type HubSync = {
  as_of: string | null
  stalled: boolean | null
  consecutive_failures: number | null
  last_attempt_at: string | null
  last_error: string | null
  newest_hub_updated_at: string | null
}
export type HubList = {
  items: HubItem[]
  /** 목록 조건(지워지지 않음 · 검증 success · AID 와 AIMN 있음)을 지나고 찾기에 맞는 수. include_deleted 면 조건 없이 센 수. */
  total: number
  /** 거르기 전 수: Hub 에서 지워지지 않은 전체(찾기 · 조건과 상관없음). */
  total_not_deleted: number
  limit: number
  offset: number
  sync: HubSync
}
export type HubEnvironment = {
  instance_key: number
  deleted: boolean
  environment: AasEnvironment | null
  environment_omitted?: "too_large"
  /** 서브모델을 어디서 모았나: 인스턴스 행의 칸 · 그 칸이 비어 서브모델 표로 채움. */
  submodels_source?: "instance" | "submodel_table"
  /** 등록이 Hub 에서 첨부를 받아 담는 설정(hub)인지 · 서버2 사본만 쓰는지(mirror)(0258). 옛 응답에는 없다. */
  aasx_source?: "hub" | "mirror"
}

const bad = (what: string): RegResult<never> => ({
  ok: false,
  error: { status: 0, code: "hub.bad_shape", message: `등록 서비스 응답 꼴이 올바르지 않습니다: ${what}` },
})

async function get<T>(url: string, check: (v: unknown) => string | null): Promise<RegResult<T>> {
  let res: Response
  try {
    res = await fetch(url, { cache: "no-store" })
  } catch {
    return { ok: false, error: { status: 0, code: "registration.service_unreachable", message: "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요." } }
  }
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }
  if (res.ok) {
    const problem = check(json)
    return problem ? bad(problem) : { ok: true, data: json as T }
  }
  const e = (json as { error?: { code?: string; message?: string } } | null)?.error
  return {
    ok: false,
    error: { status: res.status, code: e?.code ?? `http.${res.status}`, message: e?.message ?? `요청이 실패했습니다(${res.status})` },
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

export function checkList(v: unknown): string | null {
  if (!isObj(v) || !Array.isArray(v.items) || typeof v.total !== "number" || typeof v.total_not_deleted !== "number" || !isObj(v.sync)) return "목록"
  for (const it of v.items) {
    if (!isObj(it) || typeof it.instance_key !== "number" || typeof it.name !== "string" || !Array.isArray(it.contains)) return "목록 줄"
  }
  return null
}

export function checkEnvironment(v: unknown): string | null {
  if (!isObj(v) || typeof v.instance_key !== "number") return "구조"
  if (v.environment === null) return v.environment_omitted === "too_large" ? null : "구조 없음의 까닭"
  const e = v.environment
  if (!isObj(e) || !Array.isArray(e.assetAdministrationShells) || !Array.isArray(e.submodels)) return "구조"
  return null
}

export type HubQuery = { q: string; includeDeleted: boolean; limit: number; offset: number }

export const listHubInstances = (p: HubQuery) => {
  const qs = new URLSearchParams({ limit: String(p.limit), offset: String(p.offset), include_deleted: String(p.includeDeleted) })
  if (p.q.trim()) qs.set("q", p.q.trim())
  return get<HubList>(`/api/hub-instances?${qs}`, checkList)
}

export const getHubEnvironment = (instanceKey: number, includeDeleted = false) =>
  get<HubEnvironment>(`/api/hub-instances/${instanceKey}/environment${includeDeleted ? "?include_deleted=true" : ""}`, checkEnvironment)
