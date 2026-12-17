// AAS File 요소의 값 → AASX 꾸러미 안 경로. 서버(첨부 목록)와 화면(트리 노드)이 같은 규칙을 쓰려고 노드 · 브라우저 기능 없이 쓴다.
// 규칙은 등록 서비스 aasx.file_path · attachment_paths 와 같다: file: 은 / 로, 스킴 있는 주소는 쓰지 않고(네트워크 안 씀), 퍼센트 풀기 · \ → / ·
// 앞 / 떼기, 드라이브 글자 · .. 는 거절, 마지막에 경로 정리. 비었거나 「-」 · none · null 은 파일이 아니다.

/** 꾸러미 안에서 첨부를 두는 폴더. 목록 · 내려받기는 이 아래만 다룬다. */
export const ATTACHMENT_DIR = "aasx/files/"

const NOT_A_FILE = new Set(["", "-", "none", "null"])

function unquote(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text // 깨진 % 는 그대로 둔다
  }
}

/** 우리 포장이 쓰는 부분 이름 · 관계 파일은 첨부 자리가 아니다. */
function reserved(path: string): boolean {
  const low = path.toLowerCase()
  return low === "[content_types].xml" || low.startsWith("_rels/") || low.includes("/_rels/") || low.endsWith(".rels") || low === "aasx/data.json" || low === "aasx/aasx-origin"
}

/** File 값 → 정리한 꾸러미 경로. 파일을 가리키지 않거나 못 쓰는 값이면 null. */
export function normalizeFilePath(value: unknown): string | null {
  if (typeof value !== "string") return null
  let raw = value.trim()
  if (NOT_A_FILE.has(raw.toLowerCase())) return null
  if (/^file:/i.test(raw)) raw = raw.replace(/^file:\/*/i, "/")
  else if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(raw)) return null
  const path = unquote(raw).replaceAll("\\", "/").replace(/^\/+/, "")
  if (!path || /^[A-Za-z]:/.test(path)) return null
  const parts = path.split("/")
  if (parts.includes("..")) return null
  const clean = parts.filter((p) => p !== "" && p !== ".").join("/")
  return clean && !reserved(clean) ? clean : null
}

/** 내려받기 · 보기 요청의 경로가 첨부 폴더 안의 파일 하나인가. 폴더 밖 · .. · \ · 제어 글자 · 정리하면 달라지는 꼴은 모두 거절. */
export function isAttachmentPath(path: unknown): path is string {
  if (typeof path !== "string" || path.length === 0 || path.length > 1024) return false
  if (!path.startsWith(ATTACHMENT_DIR) || path.endsWith("/")) return false
  // eslint-disable-next-line no-control-regex
  if (path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path)) return false
  const parts = path.split("/")
  return !parts.some((p) => p === "" || p === "." || p === "..")
}

export type FileRef = { /** 서브모델 idShort 부터 File 의 idShort 까지 「/」 로 이은 길 */ idShortPath: string; path: string }

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** 서브모델 · 컬렉션 · 리스트 · 엔티티를 끝까지 걸어, 파일을 가리키는 File 요소마다 한 줄(길 순서). idShort 가 없는 요소는 「[순번]」. 환경은 고치지 않는다. */
export function fileRefs(environment: unknown): FileRef[] {
  const out: FileRef[] = []
  const walk = (node: unknown, trail: string[], index: number): void => {
    const r = rec(node)
    if (!r) return
    const here = [...trail, typeof r.idShort === "string" && r.idShort ? r.idShort : `[${index}]`]
    if (r.modelType === "File") {
      const path = normalizeFilePath(r.value)
      if (path) out.push({ idShortPath: here.join("/"), path })
      return
    }
    const kids = Array.isArray(r.submodelElements) ? r.submodelElements : Array.isArray(r.value) ? r.value : Array.isArray(r.statements) ? r.statements : []
    kids.forEach((kid, i) => walk(kid, here, i))
  }
  const submodels = rec(environment)?.submodels
  if (Array.isArray(submodels)) submodels.forEach((sm, i) => walk(sm, [], i))
  return out
}

/** 꾸러미 부분 이름 중 이 경로의 짝. 정확히 같은 것, 없으면 대소문자만 다른 것이 꼭 하나일 때. 없으면 null. */
export function resolvePart(path: string, parts: readonly string[]): string | null {
  if (parts.includes(path)) return path
  const low = path.toLowerCase()
  const loose = parts.filter((p) => p.toLowerCase() === low)
  return loose.length === 1 ? loose[0] : null
}
