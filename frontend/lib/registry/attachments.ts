// 서버 전용. 등록한 모델 판의 AASX 꾸러미를 등록 서비스에서 통째로 받아 연다(쓰기 6). 읽기만 — 서비스에 쓰는 길은 없다.
// 길: GET /model-registrations/{판}(aasx_sha256) → GET /catalog/models/{판}(모델 묶음의 버킷 · 전체 AAS) → GET /storage/buckets/{버킷}/object?key=sha256/<지문>.
// AASX 객체는 어느 판의 참조에도 들지 않아(저장 객체 목록에 안 나옴) 버킷 · 열쇠로 받는다. 어느 판도 쓰지 않는 객체는 올린 사람에게만 보인다 —
// 그래서 못 받으면 「첨부 0개」 가 아니라 「못 읽음」 으로 답한다. 디스크에 아무것도 남기지 않는다.
import { registryEngineUrl } from "@/lib/config"
import { REQUEST_ID_HEADER } from "@/lib/request-id"
import { serverActorRecord } from "./actor-header"
import { openPackage, PackageError, type Pack } from "./aasx-package"
import { getCatalogModel } from "./catalog"
import { getRegistration } from "./registrations"

/** 카탈로그가 모델 묶음의 버킷을 주지 않을 때의 이름(등록 서비스 기본값). */
export const DEFAULT_MODEL_BUCKET = "aas-models"
/** 등록 서비스의 AASX 받기 상한(REGISTRY_AASX_MAX_BYTES 기본값)과 같다. */
export const MAX_AASX_BYTES = 100_000_000
const FETCH_TIMEOUT_MS = 60_000

export type VersionPackage =
  | { kind: "ok"; pack: Pack; environment: unknown | null }
  | { kind: "no_package" }
  | { kind: "not_found" }
  | { kind: "unreadable" }
  | { kind: "bad_package" }
  | { kind: "unreachable" }

async function readBounded(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > max) return null
  if (!res.body) return new Uint8Array(0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** 판의 AASX 꾸러미를 받아 연다. 값(파일 이름 · 내용)은 어디에도 기록하지 않는다. */
export async function openVersionPackage(versionId: number, requestId: string, signal?: AbortSignal): Promise<VersionPackage> {
  const reg = await getRegistration(versionId)
  if (reg.kind === "not_found") return { kind: "not_found" }
  if (reg.kind === "unreachable") return { kind: "unreachable" }
  if (reg.kind !== "ok") return { kind: "unreadable" }
  const sha = reg.item.aasx_sha256
  if (!sha || !/^[0-9a-f]{64}$/.test(sha)) return { kind: "no_package" }

  const catalog = await getCatalogModel(versionId)
  const bucket = catalog.kind === "ok" ? (catalog.data.model_file?.bucket ?? DEFAULT_MODEL_BUCKET) : DEFAULT_MODEL_BUCKET
  const environment = catalog.kind === "ok" && !catalog.data.environment_omitted && catalog.data.environment ? catalog.data.environment : null

  const key = encodeURIComponent(`sha256/${sha}`)
  let res: Response
  let bytes: Uint8Array | null
  try {
    res = await fetch(`${registryEngineUrl()}/storage/buckets/${encodeURIComponent(bucket)}/object?key=${key}`, {
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) : AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { ...serverActorRecord("registry"), [REQUEST_ID_HEADER]: requestId },
    })
    if (res.status !== 200) {
      await res.body?.cancel()
      return { kind: "unreadable" }
    }
    bytes = await readBounded(res, MAX_AASX_BYTES)
  } catch {
    return { kind: "unreachable" }
  }
  if (!bytes) return { kind: "unreadable" }
  try {
    return { kind: "ok", pack: await openPackage(bytes), environment }
  } catch (e) {
    if (e instanceof PackageError) return { kind: "bad_package" }
    throw e
  }
}
