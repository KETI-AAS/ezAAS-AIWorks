"use client"

import type { TreeNode } from "@/lib/aas/aas-types"
import type { TreeSearch } from "@/lib/aas/tree-search"
import { AasTreeNode } from "./aas-tree-node"

export function AasTree({
  root,
  selectedId,
  onSelect,
  search,
}: {
  root: TreeNode
  /** 트리 안 찾기: 맞은 노드를 표시하고 위 가지를 펼친다. */
  search?: TreeSearch | null
  /** When provided, rows become selectable and the matching id is highlighted. */
  selectedId?: string
  onSelect?: (node: TreeNode) => void
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <AasTreeNode
        node={root}
        depth={0}
        selectedId={selectedId}
        onSelect={onSelect}
        search={search}
      />
    </div>
  )
}
