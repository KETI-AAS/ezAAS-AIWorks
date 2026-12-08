// AAS 트리 안 찾기(0241): 노드 이름(idShort — 없으면 보이는 이름)과 값. 대소문자 없이.
import type { TreeNode } from "./aas-types"

export type TreeSearch = {
  query: string
  /** 글이 맞은 노드 */
  matched: ReadonlySet<string>
  /** 아래에 맞은 노드가 있어 펼칠 노드 */
  open: ReadonlySet<string>
}

/** 값 칸에 보이는 글. 여러 언어 값(MultiLanguageProperty)은 글을 모두 본다. */
function valueText(node: TreeNode): string {
  if (node.value !== undefined) return node.value
  if (!Array.isArray(node.originalValue)) return ""
  return node.originalValue.map((v) => (typeof (v as { text?: unknown })?.text === "string" ? (v as { text: string }).text : "")).join(" ")
}

export function searchTree(root: TreeNode, query: string): TreeSearch | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  const matched = new Set<string>()
  const open = new Set<string>()
  const visit = (node: TreeNode): boolean => {
    const self = [node.label, node.idShort ?? "", valueText(node)].some((t) => t.toLowerCase().includes(needle))
    if (self) matched.add(node.id)
    let below = false
    for (const child of node.children ?? []) below = visit(child) || below
    if (below) open.add(node.id)
    return self || below
  }
  visit(root)
  return { query: needle, matched, open }
}
