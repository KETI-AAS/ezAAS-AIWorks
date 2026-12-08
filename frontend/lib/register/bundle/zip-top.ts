// 이미 만든 zip 묶음을 고른 순간의 점검: 맨 위 자리와 빠진 필수 파일(카드 0226 · 발견 19). React 없음.
// 규칙은 엔진 prep/bundle/rules.py 의 맨 위 자리와 같다. 파일을 다 읽지 않는다 — 끝 머리글과 중앙 목록만 File.slice 로 읽는다.
// 여기서 지나가도 엔진은 다시 모두 검사한다. zip64 는 읽지 않고 엔진에 맡긴다.

const TOP_FILES = ["entry.py", "requirements.txt", "meta.json"]
const TOP_DIRS = ["model", "code", "reference"]
const EOCD_SEARCH = 22 + 0xffff

export const NO_ANSWER_IN_ZIP = "reference/output.json 없음(선택) — 답은 맞대지 않습니다"
export const NOT_A_ZIP = "zip 묶음이 아니거나 깨졌습니다 — 다른 파일을 골라 주세요"
export const topGap = (name: string) =>
  `맨 위에 둘 수 있는 것은 entry.py · requirements.txt · meta.json · model/ · code/ · reference/ 입니다 — ${name} 은 둘 수 없습니다`

/** 중앙 목록의 항목 이름들. zip 이 아니면 null, zip64 면 undefined. */
async function entryNames(file: Blob): Promise<string[] | null | undefined> {
  const base = Math.max(0, file.size - EOCD_SEARCH)
  const tail = new DataView(await file.slice(base).arrayBuffer())
  let at = tail.byteLength - 22
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--
  if (at < 0) return null
  const count = tail.getUint16(at + 10, true)
  const size = tail.getUint32(at + 12, true)
  if (count === 0xffff || size === 0xffffffff) return undefined
  const start = base + at - size
  if (start < 0) return null
  const bytes = new Uint8Array(await file.slice(start, start + size).arrayBuffer())
  const view = new DataView(bytes.buffer)
  const names: string[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) return null
    const nameLength = view.getUint16(p + 28, true)
    names.push(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)))
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  return names
}

/** 맨 위에 둘 수 없는 이름 하나(폴더면 「이름/」). 없으면 null. 묶는 도구가 붙이는 것(__MACOSX · .DS_Store)은 엔진처럼 버린다. */
export function offendingTop(names: readonly string[]): string | null {
  for (const raw of names) {
    const isDir = raw.endsWith("/")
    const parts = (isDir ? raw.slice(0, -1) : raw).split("/")
    if (parts[0] === "__MACOSX" || parts[parts.length - 1] === ".DS_Store") continue
    const top = parts[0]
    const ok = parts.length > 1 ? TOP_DIRS.includes(top) : isDir ? TOP_DIRS.includes(top) : TOP_FILES.includes(top)
    if (!ok) return parts.length > 1 || isDir ? `${top}/` : top
  }
  return null
}

export type ZipLine = { text: string; bad: boolean }
export type ZipReport = { gap: string | null; lines: ZipLine[] }

export const missingGap = (names: readonly string[]) => `묶음에 ${names.join(" · ")} 이(가) 없습니다`
const CHILDREN_SHOWN = 5

const dropped = (name: string) => name.startsWith("__MACOSX/") || name.split("/").pop() === ".DS_Store"

/** 필수 파일 중 없는 것. 표 모델이 아니면(이미지 · 소리) 기준 파일은 따지지 않는다. */
export function missingRequired(names: readonly string[], needReference: boolean): string[] {
  const files = new Set(names.filter((n) => !n.endsWith("/")))
  const missing: string[] = []
  if (!files.has("entry.py")) missing.push("entry.py")
  if (![...files].some((n) => n.startsWith("model/"))) missing.push("model/ 아래 모델 파일")
  if (needReference && !files.has("reference/input.json")) missing.push("reference/input.json") // 기준 답(output.json)은 선택
  return missing
}

/** 맨 위 자리를 한 줄씩(폴더는 안의 파일 몇 개까지). 둘 수 없는 이름과 빠진 필수 파일은 bad. */
export function zipLines(names: readonly string[], missing: readonly string[]): ZipLine[] {
  const tops = new Map<string, string[]>()
  for (const name of names.filter((n) => !dropped(n))) {
    const at = name.indexOf("/")
    const top = at < 0 ? name : name.slice(0, at + 1)
    const rest = at < 0 ? "" : name.slice(at + 1)
    tops.set(top, [...(tops.get(top) ?? []), ...(rest ? [rest] : [])])
  }
  const lines: ZipLine[] = []
  for (const [top, children] of [...tops].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const bad = offendingTop([top]) !== null
    lines.push({ text: bad ? `${top} — 둘 수 없습니다` : top, bad })
    for (const child of children.slice(0, CHILDREN_SHOWN)) lines.push({ text: `  ${child}`, bad })
    if (children.length > CHILDREN_SHOWN) lines.push({ text: `  … 외 ${children.length - CHILDREN_SHOWN}개`, bad })
  }
  return [...lines, ...missing.map((name) => ({ text: `${name} — 없습니다`, bad: true }))]
}

/** 고른 zip 의 까닭 글과 보여 줄 줄. zip64 는 엔진에 맡긴다(gap 없음). */
export async function zipReport(file: Blob, needReference: boolean): Promise<ZipReport> {
  const names = await entryNames(file)
  if (names === undefined) return { gap: null, lines: [] }
  if (names === null) return { gap: NOT_A_ZIP, lines: [] }
  const bad = offendingTop(names)
  const missing = missingRequired(names, needReference)
  const gap = bad !== null ? topGap(bad) : missing.length > 0 ? missingGap(missing) : null
  const noAnswer = needReference && !names.includes("reference/output.json")
  return { gap, lines: [...zipLines(names, missing), ...(noAnswer ? [{ text: NO_ANSWER_IN_ZIP, bad: false }] : [])] }
}
