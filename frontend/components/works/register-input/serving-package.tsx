"use client"

import { ChevronDown, ChevronRight, File as FileIcon, Folder, FolderOpen } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { dropped, type ZipItem } from "@/lib/register/bundle/zip-top"
import { FIELD_NAME } from "@/lib/register/field-names"
import { previewEntry, roleOfPath, type Preview } from "@/lib/register/package-view"
import { packageHeadline, packageView, STATUS_WORD, type ModelReadOut, type PackageRow, type PartStatus } from "@/lib/register/serving-package"
import type { Draft, DraftCheck } from "@/lib/register/draft"

type Props = {
  scope: number
  draft: Pick<Draft, "path" | "modelFile" | "datasetFile" | "inputFile" | "answerFile">
  check: Pick<DraftCheck, "materials" | "passThrough" | "autoInput" | "states" | "missing">
  /** ② 에서 읽은 모델 파일(zip 이면 안의 목록) */
  read: ModelReadOut | null
}

/** 상태 점. 색만으로 말하지 않게 옆에 sr-only 낱말을 함께 둔다. */
const DOT: Record<PartStatus, string> = {
  ready: "bg-success",
  waiting: "bg-muted-foreground/45",
  problem: "bg-destructive",
  none: "bg-transparent ring-1 ring-inset ring-muted-foreground/60",
}
const WORST: PartStatus[] = ["problem", "waiting", "ready", "none"]

/** 트리 한 줄: 판정이 있는 줄(row) 또는 묶음에만 든 그 밖의 파일(row 없음 — 판정하지 않는다). */
export type Leaf = { path: string; name: string; row: PackageRow | null }
type Branch = { path: string; name: string; leaves: Leaf[] }
type Node = { kind: "leaf"; leaf: Leaf } | { kind: "dir"; dir: Branch }

const OTHER_DIR = "그 밖의 파일 (Other files)"

/** view.rows(판정 그대로) → 접을 수 있는 트리. zip 길이면 줄이 다루지 않는 파일을 판정 없이 덧붙인다. */
function treeOf(rows: readonly PackageRow[], extras: readonly string[]): Node[] {
  const nodes: Node[] = []
  let dir: Branch | null = null
  for (const row of rows) {
    if (row.dir) {
      dir = { path: row.path, name: row.path, leaves: [] }
      nodes.push({ kind: "dir", dir })
    } else if (row.depth === 1 && dir) {
      dir.leaves.push({ path: row.path, name: row.path.startsWith(dir.path) ? row.path.slice(dir.path.length) : row.path, row })
    } else {
      dir = null
      nodes.push({ kind: "leaf", leaf: { path: row.path, name: row.path, row } })
    }
  }
  const other: Branch = { path: OTHER_DIR, name: OTHER_DIR, leaves: [] }
  for (const path of extras) {
    const home = nodes.find((n): n is { kind: "dir"; dir: Branch } => n.kind === "dir" && path.startsWith(n.dir.path))
    if (home) home.dir.leaves.push({ path, name: path.slice(home.dir.path.length), row: null })
    else other.leaves.push({ path, name: path, row: null })
  }
  if (other.leaves.length) nodes.push({ kind: "dir", dir: other })
  return nodes
}

const leavesOf = (nodes: readonly Node[]) => nodes.flatMap((n) => (n.kind === "leaf" ? [n.leaf] : n.dir.leaves))

/** 처음 고를 파일: 문제 → 기다림 → 첫 파일. */
function firstPick(leaves: readonly Leaf[]): string | null {
  for (const s of ["problem", "waiting"] as const) {
    const hit = leaves.find((l) => l.row?.status === s)
    if (hit) return hit.path
  }
  return leaves[0]?.path ?? null
}

/** 무엇을 하는 파일인지 한 줄. 이름 규칙(roleOfPath)이 아는 것만 말하고, 모르는 것은 짐작하지 않는다. */
export function partPurpose(path: string): string {
  const role = roleOfPath(path, false)
  if (path === "entry.py") return `${role} — AI 엔진이 모델을 띄워 추론 요청에 답하는 실행 코드예요.`
  if (path === "requirements.txt") return `${role} — 모델을 돌리는 데 필요한 파이썬 패키지 목록이에요.`
  if (path === "meta.json") return `${role} — 모델의 입력 · 출력 같은 설명이에요.`
  if (path.startsWith("model/")) return "모델 파일 — 학습된 모델이에요. 추론할 때 이 파일을 읽어요."
  if (path.startsWith("reference/input")) return "기준 입력 — 등록할 때 모델에 한 번 넣어 볼 입력이에요."
  if (path.startsWith("reference/output")) return "기준 답 — 기준 입력의 기대 답이에요. 있으면 모델 답과 맞대 봐요."
  if (path === "묶음(zip)") return "올린 묶음 — AI 엔진이 받을 zip 파일이에요."
  return "묶음에 함께 든 파일이에요. 화면이 따로 살피지 않아요."
}

const NOTE_LABEL: Record<PartStatus, string> = { problem: "고칠 것", waiting: "생기는 때", none: "참고", ready: "참고" }

/**
 * 2단계 맨 아래 「서빙 묶음 (Serving package)」. 위 칸을 바꾸면 바로 바뀐다. 필수 판정에는 넣지 않는다(보이기만 한다).
 * 왼쪽 파일 트리(파일마다 상태 점) + 오른쪽 고른 파일의 키 · 값 상세(읽을 수 있으면 글 미리보기). zip 길과 파일 하나 길이 같은 틀을 쓴다.
 * 판정은 serving-package.ts(packageView) 그대로이고, 여기서는 보이는 꼴만 정한다.
 */
export function ServingPackage({ scope, draft, check, read }: Props) {
  const view = packageView(draft, check, read)
  const file = draft.modelFile
  const zip = view.kind === "zip" && file && read && read.of === file && read.done && read.facts?.kind === "zip" && read.items ? { file, items: read.items } : null
  const zipItems = zip?.items ?? null
  const extras = useMemo(() => {
    if (!zipItems) return []
    const covered = new Set(view.rows.map((r) => r.path))
    return zipItems.map((i) => i.name).filter((n) => !n.endsWith("/") && !dropped(n) && !covered.has(n))
  }, [zipItems, view.rows])
  const tree = treeOf(view.rows, extras)
  const leaves = leavesOf(tree)
  const [chosen, setChosen] = useState<string | null>(null)
  const [closed, setClosed] = useState<Set<string>>(() => new Set([OTHER_DIR]))
  const [open, setOpen] = useState(view.problem > 0)
  // 문제가 새로 생기면 열어 보인다(접은 뒤 사람이 닫은 것은 문제 수가 바뀔 때만 다시 연다)
  useEffect(() => {
    if (view.problem > 0) setOpen(true)
  }, [view.problem])
  const picked = chosen && leaves.some((l) => l.path === chosen) ? chosen : firstPick(leaves)

  const toggle = (path: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const base = `register-${scope}-package`
  // id 에 경로를 쓰지 않는다(빈칸 · 괄호가 든 이름이 있다). 파일 차례로 짓는다.
  const idOf = (path: string) => `${base}-part-${leaves.findIndex((l) => l.path === path)}`
  return (
    // 열고 닫기(사람 12-23 「서빙 묶음 … 열고 닫기로」): 접힌 채로도 머리 한 줄(파일 n개 중 준비됨 · 문제)은 보인다. 문제가 있으면 처음부터 연다
    <details
      role="region"
      aria-label="서빙 묶음"
      data-serving-package={view.kind}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group flex flex-col rounded-2xl bg-card ring-1 ring-border"
    >
      <summary data-package-summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-5 md:px-7 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1 text-lg font-bold tracking-tight">
            {FIELD_NAME.servingPackage}
            {/* 설명 단추를 눌러도 접히지 않게 */}
            <span onClick={(e) => e.preventDefault()}>
              <TermTip k="servingPackage" />
            </span>
          </span>
          <span data-package-headline className="text-sm leading-relaxed text-muted-foreground">
            {packageHeadline(view)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 pt-1 text-sm text-muted-foreground">
          <span className="group-open:hidden">펼치기</span>
          <span className="hidden group-open:inline">접기</span>
          <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-border p-5 md:px-7">
        <ul aria-label="점의 뜻" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {(["ready", "waiting", "problem", "none"] as const).map((s) => (
            <li key={s} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2 rounded-full", DOT[s])} />
              {STATUS_WORD[s]}
            </li>
          ))}
        </ul>

      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ul role="tree" aria-label="묶음 파일 나무" className="flex max-h-96 flex-col overflow-auto rounded-xl bg-muted/30 p-2 text-sm">
          {tree.map((node) =>
            node.kind === "leaf" ? (
              <LeafRow key={node.leaf.path} leaf={node.leaf} depth={0} picked={picked} idOf={idOf} onPick={setChosen} />
            ) : (
              <DirRow key={node.dir.path} dir={node.dir} open={!closed.has(node.dir.path)} picked={picked} idOf={idOf} onToggle={toggle} onPick={setChosen} />
            ),
          )}
        </ul>
        <div className="min-w-0">
          {leaves.map((leaf) => (
            <PartDetail key={leaf.path} id={idOf(leaf.path)} leaf={leaf} hidden={leaf.path !== picked} kind={view.kind} zip={zip} />
          ))}
        </div>
      </div>
      </div>
    </details>
  )
}

function Dot({ status }: { status: PartStatus | null }) {
  if (!status) return <span aria-hidden className="size-2 shrink-0" />
  return (
    <>
      <span aria-hidden data-dot={status} className={cn("size-2 shrink-0 rounded-full", DOT[status])} />
      <span className="sr-only">{STATUS_WORD[status]}</span>
    </>
  )
}

function LeafRow({ leaf, depth, picked, idOf, onPick }: { leaf: Leaf; depth: number; picked: string | null; idOf: (path: string) => string; onPick: (path: string) => void }) {
  const on = picked === leaf.path
  const status = leaf.row?.status ?? null
  return (
    <li role="none" data-package-row={leaf.row ? leaf.path : undefined} data-package-status={status ?? undefined} data-package-extra={leaf.row ? undefined : leaf.path}>
      <button
        type="button"
        role="treeitem"
        aria-selected={on}
        aria-controls={idOf(leaf.path)}
        onClick={() => onPick(leaf.path)}
        style={{ paddingLeft: `${depth * 18 + 8}px` }}
        className={cn("flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left hover:bg-muted", on && "bg-primary/10 font-semibold", status === "problem" && "text-destructive")}
      >
        <FileIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{leaf.name}</span>
        <Dot status={status} />
      </button>
    </li>
  )
}

function DirRow({ dir, open, picked, idOf, onToggle, onPick }: { dir: Branch; open: boolean; picked: string | null; idOf: (path: string) => string; onToggle: (path: string) => void; onPick: (path: string) => void }) {
  const statuses = dir.leaves.map((l) => l.row?.status).filter((s): s is PartStatus => !!s)
  const worst = WORST.find((s) => statuses.includes(s)) ?? null
  const Icon = open ? FolderOpen : Folder
  return (
    <li role="none" data-package-dir={dir.path}>
      <button type="button" role="treeitem" aria-expanded={open} onClick={() => onToggle(dir.path)} className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 pl-1 text-left font-medium hover:bg-muted">
        {open ? <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{dir.name}</span>
        {!open ? <Dot status={worst} /> : null}
      </button>
      {open && dir.leaves.length ? (
        <ul role="group" className="flex flex-col">
          {dir.leaves.map((leaf) => (
            <LeafRow key={leaf.path} leaf={leaf} depth={1} picked={picked} idOf={idOf} onPick={onPick} />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/** 고른 파일의 키 · 값. 모든 파일의 상세가 그려지고 고른 것만 보인다(hidden). */
export function PartDetail({ id, leaf, hidden, kind, zip }: { id: string; leaf: Leaf; hidden: boolean; kind: "none" | "zip" | "built"; zip: { file: Blob; items: readonly ZipItem[] } | null }) {
  const row = leaf.row
  const status = row?.status ?? null
  const item = zip?.items.find((i) => i.name === leaf.path) ?? null
  return (
    <div id={id} role="group" hidden={hidden} aria-label={`${leaf.path} 상세`} data-package-detail={leaf.path} className="flex h-full flex-col gap-3 rounded-xl p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 break-all text-base font-semibold">{leaf.name}</h4>
        {status ? (
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", status === "problem" ? "bg-destructive/10 text-destructive" : status === "ready" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
            <span aria-hidden className={cn("size-2 rounded-full", DOT[status])} />
            {STATUS_WORD[status]}
          </span>
        ) : null}
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{partPurpose(leaf.path)}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">경로 (Path)</dt>
        <dd className="break-all font-mono text-[13px]">{leaf.path}</dd>
        <dt className="text-muted-foreground">출처 (Source)</dt>
        <dd className="break-words">{row?.origin || "올린 묶음 안"}</dd>
        <dt className="text-muted-foreground">상태 (Status)</dt>
        <dd>{status ? STATUS_WORD[status] : "살피지 않음"}</dd>
      </dl>
      {row?.note ? (
        <p data-package-note={status ?? undefined} className={cn("rounded-lg px-3 py-2 text-sm leading-relaxed", status === "problem" ? "bg-destructive/10 font-medium text-destructive" : "bg-muted/60 text-muted-foreground")}>
          <span className="font-semibold">{NOTE_LABEL[status ?? "none"]}</span> · {row.note}
        </p>
      ) : null}
      {hidden ? null : item && zip ? (
        <TextPreview key={leaf.path} file={zip.file} item={item} />
      ) : (
        <p className="mt-auto text-xs text-muted-foreground">{kind === "zip" ? "미리보기 없음" : leaf.path.startsWith("model/") ? "에서 올린 파일을 그대로 넣어요 — 미리보기 없음" : "등록할 때 만들어요 — 지금은 미리보기가 없어요"}</p>
      )}
    </div>
  )
}

function TextPreview({ file, item }: { file: Blob; item: ZipItem }) {
  const [value, setValue] = useState<Preview | null>(null)
  useEffect(() => {
    let current = true
    previewEntry(file, item)
      .catch((): Preview => ({ kind: "none", reason: "미리보기 없음 (읽지 못했어요)" }))
      .then((v) => {
        if (current) setValue(v)
      })
    return () => {
      current = false
    }
  }, [file, item])
  return (
    <div data-code-pane className="flex min-w-0 flex-col overflow-hidden rounded-lg bg-zinc-900 text-zinc-100">
      <p className="border-b border-zinc-700 px-3 py-1.5 text-xs text-zinc-400">미리보기 (Preview)</p>
      {value?.kind === "text" ? (
        <pre data-preview-kind={value.json ? "json" : "text"} tabIndex={0} className="max-h-64 overflow-auto p-3 text-[13px] leading-relaxed whitespace-pre-wrap break-all">
          {value.text}
        </pre>
      ) : (
        <p data-preview-kind="none" className="p-3 text-sm text-zinc-400">
          {value?.kind === "none" ? value.reason : "불러오는 중이에요"}
        </p>
      )}
    </div>
  )
}
