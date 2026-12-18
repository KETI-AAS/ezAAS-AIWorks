"use client"

import { ChevronDown, ChevronRight, File as FileIcon, Folder, FolderOpen } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import type { ZipItem } from "@/lib/register/bundle/zip-top"
import { buildTree, defaultPick, previewEntry, type Preview, type TreeNode } from "@/lib/register/package-view"

type Props = {
  scope: number
  file: Blob
  items: readonly ZipItem[]
}

/** 「패키지 구성 (Package contents)」: 왼쪽 파일 트리와 역할 칩, 오른쪽 어두운 글 미리보기. 접고 펼 수 있다. */
export function PackagePanel({ scope, file, items }: Props) {
  const tree = useMemo(() => buildTree(items), [items])
  const [shown, setShown] = useState(true)
  const [closed, setClosed] = useState<Set<string>>(() => new Set())
  const [picked, setPicked] = useState<string | null>(() => defaultPick(tree))
  const [preview, setPreview] = useState<{ path: string; value: Preview } | null>(null)

  useEffect(() => {
    if (!shown || !picked) return
    const item = items.find((i) => i.name === picked)
    if (!item) return
    let current = true
    previewEntry(file, item)
      .catch((): Preview => ({ kind: "none", reason: "미리보기 없음 (읽지 못했어요)" }))
      .then((value) => {
        if (current) setPreview({ path: picked, value })
      })
    return () => {
      current = false
    }
  }, [shown, picked, file, items])

  const toggleDir = (path: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const bodyId = `register-${scope}-package-body`
  const value = preview && preview.path === picked ? preview.value : null

  return (
    <section aria-label="패키지 구성" data-package-panel className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[15px] font-semibold">패키지 구성 (Package contents)</h4>
        <button type="button" onClick={() => setShown((v) => !v)} aria-expanded={shown} aria-controls={bodyId} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-muted-foreground hover:bg-muted">
          {shown ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
          {shown ? "접기" : "펼치기"}
        </button>
      </div>
      <div id={bodyId} hidden={!shown}>
        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul role="tree" aria-label="파일 트리" className="flex max-h-80 flex-col overflow-auto rounded-lg bg-muted/30 p-2 text-sm">
            <TreeRows nodes={tree} depth={0} closed={closed} picked={picked} onDir={toggleDir} onPick={setPicked} />
          </ul>
          <div data-code-pane className="flex min-w-0 flex-col overflow-hidden rounded-lg bg-zinc-900 text-zinc-100">
            <p className="truncate border-b border-zinc-700 px-3 py-1.5 text-xs text-zinc-400">{picked ?? "파일을 골라 주세요"}</p>
            {value?.kind === "text" ? (
              <pre data-preview-kind={value.json ? "json" : "text"} tabIndex={0} className="max-h-72 overflow-auto p-3 text-[13px] leading-relaxed whitespace-pre-wrap break-all">
                {value.text}
              </pre>
            ) : (
              <p data-preview-kind="none" className="p-3 text-sm text-zinc-400">
                {value?.kind === "none" ? value.reason : picked ? "불러오는 중이에요" : "미리 볼 파일이 없어요"}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function TreeRows({ nodes, depth, closed, picked, onDir, onPick }: { nodes: TreeNode[]; depth: number; closed: Set<string>; picked: string | null; onDir: (path: string) => void; onPick: (path: string) => void }) {
  return (
    <>
      {nodes.map((node) => {
        const open = !closed.has(node.path)
        const Icon = node.dir ? (open ? FolderOpen : Folder) : FileIcon
        return (
          <li key={node.path} role="none" data-tree-node={node.path}>
            <button
              type="button"
              role="treeitem"
              aria-expanded={node.dir ? open : undefined}
              aria-selected={!node.dir && picked === node.path}
              onClick={() => (node.dir ? onDir(node.path) : onPick(node.path))}
              style={{ paddingLeft: `${depth * 16 + 8}px` }}
              className={cn("flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left hover:bg-muted", !node.dir && picked === node.path && "bg-primary/10 font-semibold")}
            >
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{node.dir ? `${node.name}/` : node.name}</span>
              {node.role ? (
                <span data-role-chip className="ml-auto shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  {node.role}
                </span>
              ) : null}
            </button>
            {node.dir && open && node.children.length ? (
              <ul role="group" className="flex flex-col">
                <TreeRows nodes={node.children} depth={depth + 1} closed={closed} picked={picked} onDir={onDir} onPick={onPick} />
              </ul>
            ) : null}
          </li>
        )
      })}
    </>
  )
}
