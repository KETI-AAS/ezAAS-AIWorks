// 첨부 화면 규칙(쓰기 6). React · 브라우저 기능 없음 — 트리 노드가 어떤 단추를 갖는지, 상세의 목록 줄, 미리보기 글 만들기를 여기서 정한다.
import { normalizeFilePath, resolvePart } from "@/lib/aas/attachment-paths"
import type { TreeNode } from "@/lib/aas/aas-types"

/** 꾸러미에 실제로 든 첨부 하나. */
export type StoredAttachment = { path: string; size: number; contentType: string; sha256: string; referencedBy: string[] }
/** File 요소가 가리키지만 꾸러미에 없는 경로. */
export type MissingAttachment = { path: string; missing: true; referencedBy: string[] }
export type AttachmentItem = StoredAttachment | MissingAttachment

export const isMissing = (item: AttachmentItem): item is MissingAttachment => "missing" in item && item.missing === true

/** 화면 서버 GET /api/model-versions/{판}/attachments 의 답. no_package 는 이 판에 AASX 꾸러미가 기록돼 있지 않다는 뜻이다(첨부 0개와 다르다). 꾸러미를 못 읽으면 이 꼴이 아니라 오류 응답이다. */
export type AttachmentsBody = { state: "ok"; refs: "known" | "unknown"; items: AttachmentItem[] } | { state: "no_package"; items: [] }

export const PREVIEW_CAP_BYTES = 64 * 1024

export type PreviewKind = "json" | "text" | "image"

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"])

/** 보기로 열 수 있는 종류. 그 밖(엑셀 · 압축 · 모르는 형식)은 내려받기만. */
export function previewKind(contentType: string, path: string): PreviewKind | null {
  const type = contentType.split(";")[0].trim().toLowerCase()
  const ext = path.toLowerCase().split(".").pop() ?? ""
  if (type === "application/json" || type.endsWith("+json") || ext === "json") return "json"
  if (IMAGE_TYPES.has(type)) return "image"
  if (type.startsWith("text/") || type === "application/xml" || ["txt", "csv", "md", "xml", "log"].includes(ext)) return "text"
  return null
}

export type FileNodeAction =
  | { kind: "stored"; path: string; contentType: string; size: number; preview: PreviewKind | null }
  | { kind: "missing"; path: string }
  | { kind: "none" }

/** 트리의 File 노드 하나가 가질 단추. 값이 빈 File · 파일이 아닌 값 · 아직 못 읽은 목록 · File 이 아닌 노드는 none(지금 그대로). */
export function fileNodeAction(node: Pick<TreeNode, "type" | "originalValue" | "value">, items: readonly AttachmentItem[] | null): FileNodeAction {
  if (node.type !== "File" || !items) return { kind: "none" }
  const path = normalizeFilePath(typeof node.originalValue === "string" ? node.originalValue : node.value)
  if (!path) return { kind: "none" }
  const stored = items.filter((i): i is StoredAttachment => !isMissing(i))
  const part = resolvePart(path, stored.map((i) => i.path))
  if (part !== null) {
    const hit = stored.find((i) => i.path === part) as StoredAttachment
    return { kind: "stored", path: hit.path, contentType: hit.contentType, size: hit.size, preview: previewKind(hit.contentType, hit.path) }
  }
  return items.some((i) => isMissing(i) && i.path === path) ? { kind: "missing", path } : { kind: "none" }
}

export type AttachmentRows = { title: string; stored: StoredAttachment[]; missing: MissingAttachment[] }

/** 모델 상세의 「첨부파일 (Attachments) n개」 목록. n 은 꾸러미에 실제로 든 것만 센다. */
export function attachmentRows(items: readonly AttachmentItem[]): AttachmentRows {
  const stored = items.filter((i): i is StoredAttachment => !isMissing(i))
  const missing = items.filter(isMissing)
  return { title: `첨부파일 (Attachments) ${stored.length}개`, stored, missing }
}

/** 파일 이름(경로의 마지막 조각). */
export const baseName = (path: string): string => path.split("/").pop() ?? path

/** Content-Disposition 값: ASCII 이름 + UTF-8 이름(RFC 5987). 항상 내려받기(attachment)다. */
export function downloadDisposition(path: string): string {
  const name = baseName(path)
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, "_")
  const utf8 = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`
}

/** 미리보기 글. JSON 은 다 읽었을 때만 들여써 정리한다(잘렸으면 원문 앞부분 그대로). */
export function previewText(text: string, kind: "json" | "text", truncated: boolean): string {
  if (kind === "json" && !truncated) {
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return text // JSON 이 아니면 있는 그대로
    }
  }
  return text
}

/** 스트림에서 상한까지만 읽고 나머지는 받지 않는다. */
export async function readCapped(body: ReadableStream<Uint8Array>, cap: number): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  let truncated = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const room = cap - total
    if (value.length > room) {
      if (room > 0) chunks.push(value.subarray(0, room))
      total = cap
      truncated = true
      await reader.cancel()
      break
    }
    chunks.push(value)
    total += value.length
    if (total === cap) {
      // 정확히 상한만큼이면 뒤에 더 있는지 한 번 더 본다.
      const next = await reader.read()
      if (!next.done) {
        truncated = true
        await reader.cancel()
      }
      break
    }
  }
  const bytes = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.length
  }
  return { bytes, truncated }
}
