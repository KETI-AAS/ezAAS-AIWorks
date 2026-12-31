// 올린 묶음(zip)의 「패키지 구성」: 파일 트리 · 역할 칩 · 글 미리보기. React 없음.
// 역할은 맨 위 자리 규칙(zip-top · model-read 의 ZipParts)이 아는 이름만 붙인다 — 다른 이름은 짐작하지 않는다.
import { dropped, itemText, type ZipItem } from "@/lib/register/bundle/zip-top"
import { extensionOf } from "@/lib/register/bundle/tools"

export type TreeNode = {
  name: string
  /** zip 안의 경로(폴더는 끝의 / 없이) */
  path: string
  dir: boolean
  size: number | null
  /** 역할 칩 글. 없으면 null */
  role: string | null
  children: TreeNode[]
}

/** 역할 이름. 맨 위 자리 부품(entry · requirements · meta · model/ · reference/)만. */
export const ROLE = {
  entry: "실행 진입점",
  requirements: "의존성",
  meta: "메타데이터",
  model: "모델 파일",
  reference: "기준 입력 · 답",
  refInput: "기준 입력",
  refOutput: "기준 답",
} as const

export function roleOfPath(path: string, dir: boolean): string | null {
  if (!dir) {
    if (path === "entry.py") return ROLE.entry
    if (path === "requirements.txt") return ROLE.requirements
    if (path === "meta.json") return ROLE.meta
    if (/^reference\/input\.[^/]+$/.test(path)) return ROLE.refInput
    if (/^reference\/output\.[^/]+$/.test(path)) return ROLE.refOutput
    return null
  }
  if (path === "model") return ROLE.model
  if (path === "reference") return ROLE.reference
  return null
}

/** 중앙 목록 → 트리. 폴더가 목록에 없어도 파일 경로가 만든다. 폴더가 먼저, 이름 순. 묶는 도구가 붙인 항목은 뺀다. */
export function buildTree(items: readonly Pick<ZipItem, "name" | "size">[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", dir: true, size: null, role: null, children: [] }
  for (const item of items) {
    if (dropped(item.name)) continue
    const isDir = item.name.endsWith("/")
    const parts = item.name.replace(/\/$/, "").split("/").filter(Boolean)
    let at = root
    parts.forEach((part, i) => {
      const last = i === parts.length - 1
      const path = parts.slice(0, i + 1).join("/")
      const dir = !last || isDir
      let node = at.children.find((c) => c.name === part && c.dir === dir)
      if (!node) {
        node = { name: part, path, dir, size: dir ? null : item.size, role: roleOfPath(path, dir), children: [] }
        at.children.push(node)
      }
      at = node
    })
  }
  const order = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => (a.dir === b.dir ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.dir ? -1 : 1))
    nodes.forEach((n) => order(n.children))
  }
  order(root.children)
  return root.children
}

/** 트리의 파일(폴더 아닌 것)을 보이는 차례로. */
export function flatFiles(nodes: readonly TreeNode[]): TreeNode[] {
  return nodes.flatMap((n) => (n.dir ? flatFiles(n.children) : [n]))
}

/** 한 번에 읽는 글의 상한. */
export const PREVIEW_MAX = 64 * 1024
const PREVIEW_EXT = new Set([".json", ".txt", ".py", ".csv", ".md", ".yaml", ".yml"])

export const canPreviewExt = (name: string) => PREVIEW_EXT.has(extensionOf(name))

/** 처음 보여 줄 파일: 메타 · 실행 코드 · 의존성 순, 없으면 목록의 첫 미리볼 수 있는 파일. 없으면 null. */
export function defaultPick(nodes: readonly TreeNode[]): string | null {
  const files = flatFiles(nodes)
  const found = ["meta.json", "entry.py", "requirements.txt"].map((p) => files.find((f) => f.path === p)).find(Boolean) ?? files.find((f) => canPreviewExt(f.name))
  return found?.path ?? null
}

export type Preview = { kind: "text"; text: string; json: boolean } | { kind: "none"; reason: string }

function sizeText(bytes: number): string {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`
}

export const noPreview = (size: number, name: string): Preview => ({ kind: "none", reason: `미리보기 없음 (${sizeText(size)} · ${extensionOf(name) || "확장자 없음"})` })

/** 글 파일 하나를 읽어 미리 보여 줄 글로. 형식이 글이 아니거나 상한을 넘거나 풀 수 없으면 「미리보기 없음」. JSON 은 들여쓰기로 다시 쓴다. */
export async function previewEntry(file: Blob, item: ZipItem): Promise<Preview> {
  if (!canPreviewExt(item.name) || item.size > PREVIEW_MAX) return noPreview(item.size, item.name)
  const text = await itemText(file, item, PREVIEW_MAX)
  if (text === null || text.includes("\u0000") || text.includes("�")) return noPreview(item.size, item.name)
  if (extensionOf(item.name) === ".json") {
    try {
      return { kind: "text", text: JSON.stringify(JSON.parse(text), null, 2), json: true }
    } catch {
      // 깨진 JSON 은 있는 그대로 보여 준다.
    }
  }
  return { kind: "text", text, json: false }
}
