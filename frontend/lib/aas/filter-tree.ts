import type { TreeNode } from "@/lib/aas/aas-types"

/** 찾기 결과: 남긴 트리 · 처음에 열어 둘 줄(맞은 줄로 가는 길) · 맞은 줄 수. */
export type TreeFilter = { root: TreeNode | null; open: Set<string>; hits: number }

const textOf = (node: TreeNode) => [node.label, node.idShort, node.value].filter(Boolean).join("\n").toLowerCase()

/**
 * 이름 · idShort · 값에 찾는 말이 든 줄과 그 위 줄만 남긴다.
 * 아래에도 맞은 줄이 있으면 맞은 가지만 남기고, 아래에 맞은 줄이 없는 맞은 줄은 아래를 그대로 두되 닫힌 채로 둔다.
 * 맞은 줄로 가는 길만 연다.
 * 찾는 말이 비면 트리를 그대로 돌려준다.
 */
export function filterTree(root: TreeNode, query: string): TreeFilter {
  const q = query.trim().toLowerCase()
  const open = new Set<string>()
  if (!q) return { root, open, hits: 0 }
  let hits = 0

  const walk = (node: TreeNode): TreeNode | null => {
    const kept = (node.children ?? []).map(walk).filter((c): c is TreeNode => c !== null)
    const self = textOf(node).includes(q)
    if (self) hits += 1
    if (kept.length > 0) {
      open.add(node.id)
      return { ...node, children: kept }
    }
    return self ? node : null
  }

  const kept = walk(root)
  if (kept) open.add(kept.id)
  return { root: kept, open, hits }
}

/** 등록 화면의 처음 열림: 뿌리와 AAS 까지 열어 서브모델 이름이 보이고, 그 아래와 ConceptDescriptions 묶음은 닫힘. */
export const openToSubmodels = (node: TreeNode) => node.type === "Environment" || node.type === "AssetAdministrationShell"
