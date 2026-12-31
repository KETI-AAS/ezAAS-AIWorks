// 이미 만든 zip 의 목록 읽기와 엔진의 맨 위 자리 규칙(카드 0226 · 0237). React 없음.
// 규칙은 엔진 prep/bundle/rules.py 의 맨 위 자리와 같다. 파일을 다 읽지 않는다 — 끝 머리글 · 중앙 목록 · 지역 머리글만 File.slice 로 읽는다.
// 여기서 지나가도 엔진은 다시 모두 검사한다.

const TOP_FILES = ["entry.py", "requirements.txt", "meta.json"]
export const TOP_DIRS = ["model", "code", "reference"]
const EOCD_SEARCH = 22 + 0xffff

/** 중앙 목록의 항목 하나. 이름의 \ 는 / 로 읽는다. */
export type ZipItem = {
  raw: string
  name: string
  flags: number
  method: number
  crc: number
  compressedSize: number
  size: number
  /** 지역 머리글 자리(파일 맨 앞부터) */
  offset: number
}

/** UTF-8 표시가 없는 이름은 UTF-8 로 읽어 보고, 아니면 한글 Windows 의 CP949 로 읽는다. */
function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("euc-kr").decode(bytes)
  }
}

/** 중앙 목록. zip 이 아니면 null, zip64 면 undefined(여기서 다루지 않고 엔진에 맡긴다). */
export async function readZip(file: Blob): Promise<ZipItem[] | null | undefined> {
  const base = Math.max(0, file.size - EOCD_SEARCH)
  const tail = new DataView(await file.slice(base).arrayBuffer())
  let at = tail.byteLength - 22
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--
  if (at < 0) return null
  const count = tail.getUint16(at + 10, true)
  const size = tail.getUint32(at + 12, true)
  if (count === 0xffff || size === 0xffffffff) return undefined
  const start = base + at - size
  const prefix = start - tail.getUint32(at + 16, true) // zip 앞에 붙은 바이트
  if (start < 0 || prefix < 0) return null
  const bytes = new Uint8Array(await file.slice(start, start + size).arrayBuffer())
  const view = new DataView(bytes.buffer)
  const items: ZipItem[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) return null
    const nameLength = view.getUint16(p + 28, true)
    const raw = decodeName(bytes.subarray(p + 46, p + 46 + nameLength))
    items.push({
      raw,
      name: raw.replaceAll("\\", "/"),
      flags: view.getUint16(p + 8, true),
      method: view.getUint16(p + 10, true),
      crc: view.getUint32(p + 16, true),
      compressedSize: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      offset: prefix + view.getUint32(p + 42, true),
    })
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  return items
}

/** 항목의 압축된 바이트 그대로(풀지 않는다). */
export async function itemData(file: Blob, item: ZipItem): Promise<Blob> {
  const head = new DataView(await file.slice(item.offset, item.offset + 30).arrayBuffer())
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error("zip 의 지역 머리글을 읽지 못했습니다")
  const from = item.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true)
  if (from + item.compressedSize > file.size) throw new Error("zip 이 잘렸습니다")
  return file.slice(from, from + item.compressedSize)
}

/** 작은 항목 하나의 글(저장 0 · deflate 8 — 브라우저 DecompressionStream). max 를 넘거나 못 읽으면 null. */
export async function itemText(file: Blob, item: ZipItem, max: number): Promise<string | null> {
  try {
    if (item.size > max || item.compressedSize > max || (item.method !== 0 && item.method !== 8)) return null
    const data = await itemData(file, item)
    const body = item.method === 0 ? data.stream() : data.stream().pipeThrough(new DecompressionStream("deflate-raw"))
    return new TextDecoder().decode(await new Response(body).arrayBuffer())
  } catch {
    return null
  }
}

/** 항목을 풀어 앞 n 바이트만(저장 0 · deflate 8). 다 풀지 않고 n 을 채우면 멈춘다. 못 읽으면 null. */
export async function itemHead(file: Blob, item: ZipItem, n: number): Promise<Uint8Array | null> {
  try {
    if (item.method !== 0 && item.method !== 8) return null
    const data = await itemData(file, item)
    if (item.method === 0) return new Uint8Array(await data.slice(0, n).arrayBuffer())
    const reader = data.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader()
    const out = new Uint8Array(n)
    let got = 0
    while (got < n) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const take = Math.min(value.length, n - got)
      out.set(value.subarray(0, take), got)
      got += take
    }
    await reader.cancel().catch(() => {})
    return out.subarray(0, got)
  } catch {
    return null
  }
}

/** 묶는 도구가 붙이는 것 — 엔진처럼 버린다. */
export const dropped = (name: string) => name.split("/")[0] === "__MACOSX" || name.replace(/\/$/, "").split("/").pop() === ".DS_Store"

/** 맨 위에 둘 수 없는 이름 하나(폴더면 「이름/」). 없으면 null. */
export function offendingTop(names: readonly string[]): string | null {
  for (const raw of names) {
    if (dropped(raw)) continue
    const isDir = raw.endsWith("/")
    const parts = (isDir ? raw.slice(0, -1) : raw).split("/")
    const top = parts[0]
    const ok = parts.length > 1 ? TOP_DIRS.includes(top) : isDir ? TOP_DIRS.includes(top) : TOP_FILES.includes(top)
    if (!ok) return parts.length > 1 || isDir ? `${top}/` : top
  }
  return null
}
