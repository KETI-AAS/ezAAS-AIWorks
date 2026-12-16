/**
 * 실제 자료 어댑터 — Hub 읽기(서버 전용). 등록 서비스(RegistryEngine)의 Hub 동기화 표를 읽기만 한다.
 *
 * - 브라우저용 중계(app/api/hub-instances)를 거치지 않고 서버에서 서비스를 직접 부른다(머리글은 actor-header 한 곳).
 * - 요청 때 읽으므로 먼저 `await connection()`.
 * - 오류는 서비스가 준 코드와 문구를 그대로 둔다. 꼴이 틀리면 지어내지 않고 hub.bad_shape 로 답한다.
 * - 견본 모듈을 import 하지 않는다.
 */
import { connection } from "next/server"

import { registryEngineUrl } from "@/lib/config"
import { serverActorRecord } from "@/lib/registry/actor-header"
import type { HubAnswer, HubData, HubEnvironment, HubList, HubQuery, Loaded, RegError } from "./contract"
import { checkEnvironment, checkList } from "./real-hub-check"

const fail = (error: RegError): { state: "error"; error: RegError } => ({ state: "error", error })

const bad = (what: string) =>
  fail({ status: 0, code: "hub.bad_shape", message: `등록 서비스 응답 꼴이 올바르지 않습니다: ${what}` })

type Reply = { status: number; json: unknown } | { unreachable: RegError }

async function call(path: string): Promise<Reply> {
  let base: string
  try {
    base = registryEngineUrl()
  } catch (e) {
    return { unreachable: { status: 0, code: "registration.not_configured", message: e instanceof Error ? e.message : "등록 서비스 주소가 설정되지 않았습니다." } }
  }
  let res: Response
  try {
    res = await fetch(`${base}${path}`, { method: "GET", headers: serverActorRecord("registry"), cache: "no-store" })
  } catch {
    return { unreachable: { status: 0, code: "registration.service_unreachable", message: "등록 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요." } }
  }
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // 본문이 JSON 이 아니면 상태만으로 다룬다.
  }
  return { status: res.status, json }
}

function errorOf(status: number, json: unknown): RegError {
  const e = (json as { error?: { code?: string; message?: string } } | null)?.error
  return { status, code: e?.code ?? `http.${status}`, message: e?.message ?? `요청이 실패했습니다(${status})` }
}

/** 등록 화면의 문. 목록은 hubItems 가 채우므로 여기서는 빈 자료로 열어 준다(출처 없는 줄을 지어내지 않는다). */
export async function hub(): Promise<Loaded<HubData>> {
  return { state: "ok", data: { instances: [], initialStates: {} } }
}

export async function hubItems(query: HubQuery): Promise<HubAnswer<HubList>> {
  await connection()
  const qs = new URLSearchParams({ limit: String(query.limit), offset: String(query.offset), include_deleted: String(query.includeDeleted === true) })
  const q = query.q.trim()
  if (q) qs.set("q", q)
  const r = await call(`/hub-instances?${qs}`)
  if ("unreachable" in r) return fail(r.unreachable)
  if (r.status < 200 || r.status >= 300) return fail(errorOf(r.status, r.json))
  const problem = checkList(r.json)
  return problem ? bad(problem) : { state: "ok", data: r.json as HubList }
}

export async function hubEnvironment(instanceKey: number): Promise<HubAnswer<HubEnvironment | null>> {
  await connection()
  if (!Number.isSafeInteger(instanceKey) || instanceKey < 1)
    return fail({ status: 400, code: "registration.bad_request", message: "AAS 키가 올바르지 않습니다" })
  const r = await call(`/hub-instances/${instanceKey}/environment`)
  if ("unreachable" in r) return fail(r.unreachable)
  if (r.status >= 200 && r.status < 300) {
    const problem = checkEnvironment(r.json)
    return problem ? bad(problem) : { state: "ok", data: r.json as HubEnvironment }
  }
  const err = errorOf(r.status, r.json)
  if (r.status === 404 && err.code === "registration.hub_instance_not_found") return { state: "ok", data: null }
  return fail(err)
}
