// 서버 전용. 학습이 만든 모델 묶음(zip)의 맨 위 meta.json 에서 행 수(row_counts)만 읽는다.
// 묶음은 엔진 GET /train-runs/{번호}/artifacts/bundle 로 받고, 받는 크기 · 풀린 meta.json 크기에 상한을 둔다. 디스크에 아무것도 쓰지 않는다.
// 읽지 못하는 모든 경우(엔진 없음 · 상한 넘음 · zip 아님 · 칸 없음)는 null — 비율로 행 수를 셈하지 않는다.
import { inflateRawSync } from "node:zlib"

import { deployEngineUrl } from "@/lib/config"
import { setServerActor } from "@/lib/registry/actor-header"
import { itemData, readZip } from "@/lib/register/bundle/zip-top"

import { rowCountsOf, type RowCounts } from "./run-detail"

/** 받을 묶음의 상한(바이트). 모델 파일이 들어 있어 작지 않지만, 이 이상은 행 수를 읽자고 받지 않는다. */
export const MAX_BUNDLE_BYTES = 64_000_000
/** 풀린 meta.json 의 상한(바이트). */
export const MAX_META_BYTES = 1_000_000
const TIMEOUT_MS = 20_000

/** zip 바이트 → row_counts. 맨 위 meta.json 이 없거나 크거나 깨졌으면 null. */
export async function rowCountsFromBundle(bytes: Uint8Array): Promise<RowCounts | null> {
  try {
    const blob = new Blob([bytes as BlobPart])
    const items = await readZip(blob)
    const meta = items?.find((i) => i.name === "meta.json")
    if (!meta || meta.flags & 1) return null
    if (meta.size > MAX_META_BYTES || meta.compressedSize > MAX_META_BYTES) return null
    const raw = Buffer.from(await (await itemData(blob, meta)).arrayBuffer())
    let data: Buffer
    if (meta.method === 0) data = raw
    else if (meta.method === 8) data = inflateRawSync(raw, { maxOutputLength: MAX_META_BYTES })
    else return null
    if (data.length !== meta.size) return null
    return rowCountsOf(JSON.parse(data.toString("utf8")))
  } catch {
    return null
  }
}

/** 응답 몸통을 상한까지만 모은다. 넘으면 null(받기를 멈춘다). */
export async function collect(res: Response, max: number): Promise<Uint8Array | null> {
  const length = Number(res.headers.get("content-length"))
  if (Number.isFinite(length) && length > max) {
    await res.body?.cancel()
    return null
  }
  if (!res.body) return null
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = res.body.getReader()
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

/** 학습 한 번의 모델 묶음에서 행 수를 읽는다. 어떤 실패도 null. */
export async function readRowCounts(jobId: number): Promise<RowCounts | null> {
  try {
    const headers = new Headers()
    // 압축을 풀었다 다시 모으지 않도록 평문으로 받는다.
    headers.set("accept-encoding", "identity")
    setServerActor(headers, "engine")
    const res = await fetch(`${deployEngineUrl()}/train-runs/${jobId}/artifacts/bundle`, { method: "GET", headers, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) {
      await res.body?.cancel()
      return null
    }
    const bytes = await collect(res, MAX_BUNDLE_BYTES)
    return bytes === null ? null : await rowCountsFromBundle(bytes)
  } catch {
    return null
  }
}
