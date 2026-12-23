"use client"

import { Check, Clock, File as FileIcon, Folder, Minus, X } from "lucide-react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { FIELD_NAME } from "@/lib/register/field-names"
import { packageHeadline, packageView, STATUS_WORD, type ModelReadOut, type PartStatus } from "@/lib/register/serving-package"
import type { Draft, DraftCheck } from "@/lib/register/draft"

import { PackagePanel } from "./package-panel"

const MARK: Record<PartStatus, { icon: typeof Check; tile: string }> = {
  ready: { icon: Check, tile: "bg-success text-success-foreground" },
  waiting: { icon: Clock, tile: "bg-muted text-muted-foreground" },
  problem: { icon: X, tile: "bg-destructive text-destructive-foreground" },
  none: { icon: Minus, tile: "bg-muted text-muted-foreground" },
}

type Props = {
  scope: number
  draft: Draft
  check: DraftCheck
  /** ② 에서 읽은 모델 파일(zip 이면 안의 목록) */
  read: ModelReadOut | null
}

/**
 * 2단계 맨 아래 「서빙 묶음 (Serving package)」. 위 칸을 바꾸면 바로 바뀐다. 필수 판정에는 넣지 않는다(보이기만 한다).
 * zip 을 올린 길은 안에 든 파일의 미리보기(패키지 구성)를 이 칸 아래에 둔다.
 */
export function ServingPackage({ scope, draft, check, read }: Props) {
  const view = packageView(draft, check, read)
  const file = draft.modelFile
  const zip = view.kind === "zip" && file && read && read.of === file && read.done && read.facts?.kind === "zip" && read.items ? { file, items: read.items } : null
  return (
    <div role="region" aria-label="서빙 묶음" data-serving-package={view.kind} className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border md:p-7">
      <div className="flex flex-col gap-1">
        <h3 className="flex items-center gap-1 text-lg font-bold tracking-tight">
          {FIELD_NAME.servingPackage}
          <TermTip k="servingPackage" />
        </h3>
        <p data-package-headline className="text-sm leading-relaxed text-muted-foreground">
          {packageHeadline(view)}
        </p>
      </div>
      <ul aria-label="묶음 파일 나무" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-muted/20">
        {view.rows.map((row) => {
          if (row.dir) {
            return (
              <li key={row.path} data-package-dir={row.path} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold">
                <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                {row.path}
              </li>
            )
          }
          const { icon: Icon, tile } = MARK[row.status]
          return (
            <li key={row.path} data-package-row={row.path} data-package-status={row.status} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5 text-sm" style={{ paddingLeft: `${row.depth * 20 + 12}px` }}>
              <span className="flex min-w-0 flex-1 basis-56 items-center gap-2 font-medium">
                <FileIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 break-all">{row.path}</span>
              </span>
              <span className="min-w-0 flex-1 basis-56 text-muted-foreground">{row.origin}</span>
              <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", tile)}>
                    <Icon aria-hidden className="size-3" />
                  </span>
                  {STATUS_WORD[row.status]}
                </span>
                {row.note ? <span className={cn("leading-relaxed", row.status === "problem" ? "font-medium text-destructive" : "text-muted-foreground")}>{row.note}</span> : null}
              </span>
            </li>
          )
        })}
      </ul>
      {zip ? <PackagePanel key={zip.file.name + zip.file.size} scope={scope} file={zip.file} items={zip.items} /> : null}
    </div>
  )
}
