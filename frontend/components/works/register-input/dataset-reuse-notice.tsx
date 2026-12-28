"use client"

import { Info } from "lucide-react"

import { linkNotice, reuseNotice, type RegisteredDataset } from "@/lib/register/dataset-reuse"

/** ① 데이터셋 맨 위: 이 AAS 의 데이터셋 주소로 이미 등록된 데이터셋이 있을 때만 보인다. 이름 · 판 수와, 이번 파일이 어디로 들어가는지를 말한다. */
export function DatasetReuseNotice({ reuse }: { reuse: RegisteredDataset | null }) {
  if (!reuse) return null
  return (
    <p role="status" data-dataset-reuse className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm leading-relaxed">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>
        <strong data-dataset-link className="block font-semibold">
          {linkNotice(reuse)}
        </strong>
        {reuseNotice(reuse)}
      </span>
    </p>
  )
}
