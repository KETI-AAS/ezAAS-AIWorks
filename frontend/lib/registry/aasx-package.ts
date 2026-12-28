// 서버 전용. AASX 꾸러미(zip) 하나를 메모리에서 열어 첨부 폴더(aasx/files/) 아래 부분을 나열하고 하나를 꺼낸다(쓰기 6).
// 의존 없음: node:zlib · node:crypto 와 이미 있는 중앙 목록 읽기(lib/register/bundle/zip-top.ts). 디스크에 아무것도 쓰지 않는다.
import { createHash } from "node:crypto"
import { inflateRawSync } from "node:zlib"

import { ATTACHMENT_DIR, fileRefs, resolvePart } from "@/lib/aas/attachment-paths"
import type { AttachmentItem, MissingAttachment, StoredAttachment } from "@/lib/aas/attachment-view"
import { itemData, readZip, type ZipItem } from "@/lib/register/bundle/zip-top"

/** 부분 하나를 풀었을 때 상한(압축 폭탄 막기). 등록 서비스의 AASX 받기 상한과 같은 크기. */
export const MAX_PART_BYTES = 100_000_000
const MAX_ENTRIES = 5000
const MAX_CONTENT_TYPES_BYTES = 1_000_000

/** 꾸러미를 열지 못함(zip 아님 · zip64 · 암호 · 못 푸는 압축 · 크기 거짓). 메시지에 파일 이름 · 내용은 싣지 않는다. */
export class PackageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PackageError"
  }
}

type Entry = { name: string; item: ZipItem }
export type Pack = { blob: Blob; entries: Entry[] }

/** .NET 쪽 AASX 도구는 항목 이름을 퍼센트 부호로 적기도 한다(공백 → %20, 한글 → %ED…). 앞 / 를 떼고 풀어 File 값과 같은 글로 맞춘다. 못 풀면 그대로. */
function plainName(raw: string): string {
  const name = raw.replace(/^\/+/, "")
  if (!/%[0-9A-Fa-f]{2}/.test(name)) return name
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

export async function openPackage(bytes: Uint8Array): Promise<Pack> {
  const blob = new Blob([bytes as BlobPart])
  const items = await readZip(blob)
  if (items === null) throw new PackageError("AASX 꾸러미가 zip 이 아니거나 깨졌습니다")
  if (items === undefined) throw new PackageError("zip64 꾸러미는 읽지 못합니다")
  if (items.length > MAX_ENTRIES) throw new PackageError("꾸러미 안 항목이 너무 많습니다")
  const entries = items.filter((i) => !i.name.endsWith("/")).map((item) => ({ name: plainName(item.name), item }))
  return { blob, entries }
}

async function bytesOf(pack: Pack, entry: Entry, max: number): Promise<Buffer> {
  const { item } = entry
  if (item.flags & 1) throw new PackageError("암호가 걸린 zip 은 읽지 못합니다")
  if (item.size > max) throw new PackageError("꾸러미 안 파일이 너무 큽니다")
  let raw: Buffer
  try {
    raw = Buffer.from(await (await itemData(pack.blob, item)).arrayBuffer())
  } catch {
    throw new PackageError("꾸러미가 잘렸거나 깨졌습니다")
  }
  let data: Buffer
  if (item.method === 0) data = raw
  else if (item.method === 8) {
    try {
      data = inflateRawSync(raw, { maxOutputLength: max })
    } catch {
      throw new PackageError("꾸러미 안 파일을 풀지 못했습니다")
    }
  } else throw new PackageError("지원하지 않는 압축 방식입니다")
  if (data.length !== item.size) throw new PackageError("꾸러미 안 파일 크기가 맞지 않습니다")
  return data
}

const TYPE_BY_EXTENSION: Record<string, string> = {
  json: "application/json",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  xml: "application/xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
}
const OCTET = "application/octet-stream"

const attrOf = (tag: string, name: string): string | null => new RegExp(`${name}="([^"]*)"`, "i").exec(tag)?.[1] ?? null

/** [Content_Types].xml 의 Override(부분 이름) · Default(확장자) 표. 없거나 못 읽으면 빈 표. */
async function contentTypes(pack: Pack): Promise<{ overrides: Map<string, string>; defaults: Map<string, string> }> {
  const overrides = new Map<string, string>()
  const defaults = new Map<string, string>()
  const entry = pack.entries.find((e) => e.name === "[Content_Types].xml")
  if (!entry) return { overrides, defaults }
  try {
    const xml = (await bytesOf(pack, entry, MAX_CONTENT_TYPES_BYTES)).toString("utf8")
    for (const tag of xml.match(/<(Default|Override)\b[^>]*>/gi) ?? []) {
      const type = attrOf(tag, "ContentType")
      if (!type) continue
      const part = attrOf(tag, "PartName")
      const ext = attrOf(tag, "Extension")
      if (/^<Override/i.test(tag) && part) overrides.set(part.replace(/^\/+/, "").toLowerCase(), type)
      else if (ext) defaults.set(ext.toLowerCase(), type)
    }
  } catch {
    // 표를 못 읽어도 확장자 표로 이어 간다.
  }
  return { overrides, defaults }
}

const extensionOf = (name: string) => (name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "")

// 머리글에 그대로 실리므로 「종류/세부」 꼴만 받는다(꾸러미가 준 값이라 믿지 않는다).
const TOKEN_TYPE = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/

function typeOf(name: string, table: Awaited<ReturnType<typeof contentTypes>>): string {
  const ext = extensionOf(name)
  const given = table.overrides.get(name.toLowerCase()) ?? table.defaults.get(ext)
  return given && TOKEN_TYPE.test(given) ? given : (TYPE_BY_EXTENSION[ext] ?? OCTET)
}

/** 이 이름이 첨부 폴더 안의 파일인가(AAS 환경 쪽 경로와 맞대는 같은 규칙). */
const isAttachmentEntry = (e: Entry) => e.name.startsWith(ATTACHMENT_DIR) && !e.name.endsWith("/")

/**
 * 첨부 폴더 아래 부분(경로 순)과, File 요소가 가리키지만 꾸러미 어디에도 없는 경로.
 * environment 가 null 이면 가리킴을 모르므로 부분만 나열한다(referencedBy 는 빈 목록).
 * 꾸러미의 다른 폴더에는 있는데 첨부 폴더 밖인 경로는 「없음」 도 「첨부」 도 아니라서 어느 쪽에도 싣지 않는다.
 */
export async function listAttachments(pack: Pack, environment: unknown | null): Promise<AttachmentItem[]> {
  const parts = pack.entries.filter(isAttachmentEntry).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const table = await contentTypes(pack)
  const refs = environment === null ? [] : fileRefs(environment)
  const partNames = parts.map((p) => p.name)
  const everyName = pack.entries.map((e) => e.name)

  const stored: StoredAttachment[] = []
  for (const part of parts) {
    const data = await bytesOf(pack, part, MAX_PART_BYTES)
    const by = refs.filter((r) => resolvePart(r.path, partNames) === part.name).map((r) => r.idShortPath)
    stored.push({
      path: part.name,
      size: data.length,
      contentType: typeOf(part.name, table),
      sha256: createHash("sha256").update(data).digest("hex"),
      referencedBy: [...new Set(by)],
    })
  }

  const lost = new Map<string, Set<string>>()
  for (const r of refs) {
    if (resolvePart(r.path, everyName) !== null) continue
    lost.set(r.path, (lost.get(r.path) ?? new Set()).add(r.idShortPath))
  }
  const missing: MissingAttachment[] = [...lost.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, by]) => ({ path, missing: true as const, referencedBy: [...by] }))
  return [...stored, ...missing]
}

/** 첨부 폴더의 파일 하나의 바이트와 형식. 폴더 밖이거나 없으면 null. */
export async function readAttachment(pack: Pack, path: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const entry = pack.entries.find((e) => e.name === path && isAttachmentEntry(e))
  if (!entry) return null
  const table = await contentTypes(pack)
  return { bytes: await bytesOf(pack, entry, MAX_PART_BYTES), contentType: typeOf(entry.name, table) }
}
