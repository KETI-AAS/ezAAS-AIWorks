"use client"

import type { ReactNode } from "react"

import type { TreeNode } from "@/lib/aas/aas-types"
import { AasTreeNode } from "./aas-tree-node"

export function AasTree({
  root,
  selectedId,
  onSelect,
  openAt,
  nodeExtra,
}: {
  root: TreeNode
  /** 처음 열림을 정함(뿌리는 늘 열림). 없으면 위 두 층. */
  openAt?: (node: TreeNode, depth: number) => boolean
  /** When provided, rows become selectable and the matching id is highlighted. */
  selectedId?: string
  onSelect?: (node: TreeNode) => void
  /** 행 끝에 덧붙일 것(예: File 노드의 보기 · 내려받기). 없으면 지금 그대로. */
  nodeExtra?: (node: TreeNode) => ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <AasTreeNode
        node={root}
        depth={0}
        defaultOpen
        selectedId={selectedId}
        onSelect={onSelect}
        openAt={openAt}
        nodeExtra={nodeExtra}
      />
    </div>
  )
}
