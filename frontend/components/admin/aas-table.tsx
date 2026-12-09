"use client"

import { Boxes, Database, Eye, Link2, MoreHorizontal, Pencil, Plus, SlidersHorizontal } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useState, type ReactNode } from "react"

import { PairDeleteDialog } from "@/components/admin/pair-delete"
import { mayReview } from "@/components/admin/review-panel"
import { VersionHistoryDialog } from "@/components/admin/version-history"
import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SearchInput } from "@/components/ui/search-input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StatusTag } from "@/components/works/primitives"
import { needsAttention, stateOfVersion, TYPE_WORDS, type AasRow, type AasType, type RowState, type VersionRead } from "@/lib/admin/admin-rows"
import type { DeResult } from "@/lib/de/client"
import { retryPrepare } from "@/lib/register/client"
import { canReprepare, reprepareActivity } from "@/lib/register/reprepare"
import { getTaskThumbnail } from "@/lib/registry-data"
import { modelHref } from "@/lib/registry/model-links"
import { reviewFailText, type PendingReview } from "@/lib/review/review-text"
import { cn } from "@/lib/utils"
import { SHOW_INACTIVE_ACTIONS } from "@/lib/visibility"
import { noMatchText } from "@/lib/search/live-search"

type Tab = "all" | AasType | "attention"

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "dataset", label: TYPE_WORDS.dataset },
  { value: "model", label: TYPE_WORDS.model },
  { value: "pair", label: TYPE_WORDS.pair },
  { value: "attention", label: "확인 필요" },
]

// 종류 알약 — 상태 색(성공 · 주색)과 겹치지 않게 토큰 셋. 글자는 흰 카드 위 4.5 : 1 이상인 토큰만 쓴다.
const typeBadge: Record<AasType, string> = {
  dataset: "bg-success/12 text-success",
  model: "bg-primary/10 text-primary",
  pair: "bg-secondary text-secondary-foreground",
}
const typeIcon = { dataset: Database, model: Boxes, pair: Link2 }

export const ATTENTION_NOTE =
  "허용 · 조치 기능은 뒤에 만듭니다. 지금은 어떤 모델에 어떤 문제가 있는지만 보여 드립니다. 검토 대기는 아래 「검토 대기」 칸에서 승인 · 거절합니다."

export type AasTableProps = {
  rows: AasRow[]
  reads: Readonly<Record<number, VersionRead | undefined>>
  /** 목록 셋 가운데 읽지 못한 것이 있는가 */
  partial: boolean
  /** 결정을 기다리는 판(「검토 대기」 칸과 같은 목록) */
  pending: readonly PendingReview[]
  modelNames: Record<number, string>
  approve: (versionId: number) => Promise<DeResult<unknown>>
  reread: (versionId: number) => Promise<unknown>
  /** 「확인 필요」 탭에 놓는 검토 대기(승인 · 거절) 칸 */
  review?: ReactNode
}

type Attention = { key: string; versionId: number; name: string; version: string; state: RowState; href: string | null }

/** 「확인 필요」 탭의 줄: 마지막 버전이 확인됨이 아닌 모델 + 표에 없는 앞 버전의 검토 대기. */
export function attentionLines(
  rows: readonly AasRow[],
  reads: AasTableProps["reads"],
  pending: readonly PendingReview[],
  modelNames: Record<number, string>,
): Attention[] {
  const models = rows.filter((r) => r.type === "model")
  const out: Attention[] = []
  for (const row of models) {
    const state = stateOfVersion(reads[row.id])
    if (needsAttention(state)) out.push({ key: row.key, versionId: row.id, name: row.name, version: row.version, state, href: row.href })
  }
  const shown = new Set(models.map((r) => r.id))
  for (const p of pending) {
    if (shown.has(p.versionId)) continue
    out.push({
      key: p.key,
      versionId: p.versionId,
      name: modelNames[p.versionId] ?? "이름을 읽지 못함",
      version: `${p.versionId}번`,
      state: { key: "pending", label: "검토 대기", tone: "warning", problems: [`검사가 의심으로 남긴 항목: ${p.suspect}`] },
      href: modelNames[p.versionId] ? modelHref(p.versionId) : null,
    })
  }
  return out
}

export function AasTable({ rows, reads, partial, pending, modelNames, approve, reread, review }: AasTableProps) {
  const [tab, setTab] = useState<Tab>("all")
  const [query, setQuery] = useState("")
  const [history, setHistory] = useState<AasRow | null>(null)
  const [removing, setRemoving] = useState<AasRow | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const { upsertJob } = useBackgroundJobs()

  const needle = query.trim().toLowerCase()
  const matches = (name: string) => !needle || name.toLowerCase().includes(needle)
  const filtered = rows.filter((r) => (tab === "all" || r.type === tab) && matches(r.name))
  const attention = attentionLines(rows, reads, pending, modelNames)
  const attentionShown = attention.filter((a) => matches(a.name))
  // 검토 대기인 판은 위 「검토 대기」 칸에 있으므로 아래 줄로 다시 쓰지 않는다. 탭의 수는 그대로 센다.
  const waiting = new Set(pending.map((p) => p.versionId))
  const attentionListed = attentionShown.filter((a) => !waiting.has(a.versionId))
  const unknown = rows.filter((r) => r.type === "model" && ["loading", "checking", "unreadable"].includes(stateOfVersion(reads[r.id]).key)).length

  async function act(row: AasRow, run: () => Promise<string | null>) {
    setBusy(row.key)
    setErrors((e) => ({ ...e, [row.key]: "" }))
    const failed = await run()
    setBusy(null)
    if (failed) setErrors((e) => ({ ...e, [row.key]: failed }))
  }

  const approveRow = (row: AasRow) =>
    act(row, async () => {
      const r = await approve(row.id)
      if (r.kind !== "ok") return r.kind === "wait" ? r.message : reviewFailText(r)
      await reread(row.id)
      return null
    })

  const reprepareRow = (row: AasRow) =>
    act(row, async () => {
      const r = await retryPrepare(row.id)
      if (!r.ok) return `다시 검증을 시작하지 못했습니다 — ${r.error.message}`
      upsertJob(reprepareActivity(row.id, r.data.job_id))
      await reread(row.id)
      return null
    })

  return (
    <section data-testid="aas-table" className="mt-10 rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-4 border-b border-border p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">AAS 관리</h2>
          <p className="text-sm text-muted-foreground">등록된 모든 AAS를 검토하고 관리합니다.</p>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <SearchInput value={query} onSearch={setQuery} placeholder="이름 검색" aria-label="AAS 검색" wrapperClassName="min-w-0 flex-1 md:w-64 md:flex-none" />
            {SHOW_INACTIVE_ACTIONS && (
              <Button variant="outline" size="icon" aria-label="필터">
                <SlidersHorizontal data-icon="inline-start" />
              </Button>
            )}
            <Link href="/register" className={buttonVariants()}>
              <Plus data-icon="inline-start" />
              AI 자산 등록
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">이름에 들어 있는 글자로 아래 줄을 거릅니다.</p>
        </div>
      </div>

      <div className="px-5 pt-4">
        <Tabs value={tab} onValueChange={(v) => v && setTab(v as Tab)}>
          <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="h-7 flex-none px-2.5">
                {t.label}
                {t.value === "attention" && attention.length > 0 && <span className="tabular-nums">({attention.length})</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="mt-2 text-xs text-muted-foreground" data-testid="aas-hint">
          {tab === "attention" ? "모델마다 마지막 버전의 올리기 판정이 「확인됨」이 아닌 것입니다." : "상태는 모델 마지막 버전의 올리기 판정입니다. 판정이 없는 종류는 「—」입니다."}
        </p>
      </div>

      <div className="overflow-x-auto p-5">
        {partial && (
          <p role="status" className="mb-3 text-sm text-destructive" data-testid="aas-partial">
            등록 서버에서 읽지 못한 목록이 있습니다. 잠시 뒤 다시 열어 주세요.
          </p>
        )}
        {tab === "attention" ? (
          <div data-testid="attention-list">
            <p className="mb-3 text-sm text-muted-foreground" data-testid="attention-note">
              {ATTENTION_NOTE}
            </p>
            {review}
            {unknown > 0 && (
              <p className="mb-3 text-sm text-muted-foreground" data-testid="attention-unknown">
                모델 {unknown}개는 아직 판정을 몰라 이 목록에 넣지 않았습니다.
              </p>
            )}
            {attentionShown.length === 0 && (needle || pending.length === 0) ? (
              <p className="py-10 text-center text-sm font-medium">{needle ? noMatchText(query) : "확인할 모델이 없습니다"}</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {attentionListed.map((a) => (
                  <li key={a.key} data-testid={`attention-${a.key}`} className="flex flex-col gap-2 rounded-lg border border-border px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-semibold">{a.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">버전 {a.version}</span>
                      <StatusTag tone={a.state.tone}>{a.state.label}</StatusTag>
                      {a.href && (
                        <Link href={a.href} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "ml-auto")}>
                          보기
                        </Link>
                      )}
                    </div>
                    <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                      {a.state.problems.map((p) => (
                        <li key={p} className="break-all">
                          {p}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-16 text-center">
            <p className="text-sm font-medium">{needle ? noMatchText(query) : partial ? "보여 드릴 줄을 읽지 못했습니다" : "등록된 AAS가 아직 없습니다"}</p>
            {needle && <p className="text-xs text-muted-foreground">다른 검색어나 필터를 시도해 보세요.</p>}
          </div>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="px-2 py-2.5 font-medium md:px-3">이름</th>
                <th className="hidden px-3 py-2.5 font-medium md:table-cell">종류</th>
                <th className="hidden px-3 py-2.5 font-medium md:table-cell">버전</th>
                <th className="hidden px-3 py-2.5 font-medium md:table-cell">등록일</th>
                <th className="px-2 py-2.5 font-medium md:px-3">상태</th>
                <th className="px-2 py-2.5 text-right font-medium md:px-3">조치</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const read = row.type === "model" ? reads[row.id] : undefined
                const state = row.type === "model" ? stateOfVersion(read) : null
                const view = read?.kind === "ok" ? read.view : null
                const canApprove = state?.key === "pending" && mayReview()
                const canRetry = row.type === "model" && canReprepare(view)
                const Icon = typeIcon[row.type]
                return (
                  <tr key={row.key} data-testid={`aas-row-${row.key}`} className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40">
                    <td className="px-2 py-3 md:px-3">
                      <div className="flex items-center gap-3">
                        <span className="relative hidden size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10 sm:flex">
                          {row.task && getTaskThumbnail(row.task) ? (
                            <Image src={getTaskThumbnail(row.task)} alt="" fill sizes="40px" className="object-cover" />
                          ) : (
                            <Icon className="size-4.5 text-muted-foreground" aria-hidden />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block break-all font-medium text-foreground">{row.name}</span>
                          <span className="block text-xs text-muted-foreground md:hidden">{TYPE_WORDS[row.type]}</span>
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      <Badge className={cn("font-normal", typeBadge[row.type])}>{TYPE_WORDS[row.type]}</Badge>
                    </td>
                    <td className="hidden px-3 py-3 font-mono text-muted-foreground md:table-cell">{row.version}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3 tabular-nums text-muted-foreground md:table-cell">{row.registeredAt}</td>
                    <td className="px-2 py-3 md:px-3" data-testid="aas-state">
                      {state ? <StatusTag tone={state.tone}>{state.label}</StatusTag> : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-2 py-3 md:px-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link href={row.href} aria-label="보기" title="보기" className={buttonVariants({ variant: "ghost", size: "icon" })}>
                          <Eye data-icon="inline-start" />
                        </Link>
                        {SHOW_INACTIVE_ACTIONS && (
                          <Button variant="ghost" size="icon" aria-label="편집">
                            <Pencil data-icon="inline-start" />
                          </Button>
                        )}
                        {row.type === "pair" && row.versionId != null && (
                          <DropdownMenu>
                            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="더 보기" />}>
                              <MoreHorizontal data-icon="inline-start" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                              <DropdownMenuItem variant="destructive" onClick={() => setRemoving(row)}>
                                삭제
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                        {row.type !== "pair" && (
                          <DropdownMenu>
                            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="더 보기" disabled={busy === row.key} />}>
                              <MoreHorizontal data-icon="inline-start" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                              {canApprove && <DropdownMenuItem onClick={() => void approveRow(row)}>승인</DropdownMenuItem>}
                              {canRetry && <DropdownMenuItem onClick={() => void reprepareRow(row)}>다시 검증</DropdownMenuItem>}
                              <DropdownMenuItem onClick={() => setHistory(row)}>버전 기록</DropdownMenuItem>
                              {SHOW_INACTIVE_ACTIONS && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem variant="destructive">삭제</DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                      {errors[row.key] && (
                        <p role="alert" data-testid="aas-action-error" className="mt-1 max-w-56 text-right text-xs text-destructive">
                          {errors[row.key]}
                        </p>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      <VersionHistoryDialog row={history} onClose={() => setHistory(null)} />
      {removing && <PairDeleteDialog key={removing.key} row={removing} onClose={() => setRemoving(null)} />}
    </section>
  )
}
