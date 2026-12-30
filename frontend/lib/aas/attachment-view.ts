// 첨부(쓰기 6)의 형과 내려받기 이름. React · 브라우저 기능 없음.

/** 꾸러미에 실제로 든 첨부 하나. */
export type StoredAttachment = { path: string; size: number; contentType: string; sha256: string; referencedBy: string[] }
/** File 요소가 가리키지만 꾸러미에 없는 경로. */
export type MissingAttachment = { path: string; missing: true; referencedBy: string[] }
export type AttachmentItem = StoredAttachment | MissingAttachment

export const isMissing = (item: AttachmentItem): item is MissingAttachment => "missing" in item && item.missing === true

/** 화면 서버 GET /api/model-versions/{판}/attachments 의 답. no_package 는 이 판에 AASX 꾸러미가 기록돼 있지 않다는 뜻이다(첨부 0개와 다르다). 꾸러미를 못 읽으면 이 꼴이 아니라 오류 응답이다. */
export type AttachmentsBody = { state: "ok"; refs: "known" | "unknown"; items: AttachmentItem[] } | { state: "no_package"; items: [] }

/** 파일 이름(경로의 마지막 조각). */
export const baseName = (path: string): string => path.split("/").pop() ?? path

/** Content-Disposition 값: ASCII 이름 + UTF-8 이름(RFC 5987). 항상 내려받기(attachment)다. */
export function downloadDisposition(path: string): string {
  const name = baseName(path)
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, "_")
  const utf8 = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`
}
