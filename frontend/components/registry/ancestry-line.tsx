import { Layers } from "lucide-react"
import Link from "next/link"
import { Fragment } from "react"

import { ancestrySegments, ancestryText } from "@/lib/registry/ancestry-text"
import type { CatalogAncestry } from "@/lib/registry/catalog-types"
import { cn } from "@/lib/utils"

// 바탕 모델 계보 한 줄(0259): 바탕 모델 · 바로 위 모델 · 몇 대째 · 맨 처음 모델. 글은 lib/registry/ancestry-text 가 만든다.
// compact: 목록 카드 · 학습 1단계 카드 안의 짧은 줄 — 카드 전체가 링크 · 단추라 링크를 만들지 않는다.
const LINK = "font-medium text-primary underline-offset-4 hover:underline"

export function AncestryLine({ ancestry, compact = false, className }: { ancestry: CatalogAncestry; compact?: boolean; className?: string }) {
  const segments = ancestrySegments(ancestry, compact)
  if (compact) {
    const text = ancestryText(ancestry, true)
    return (
      <p className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)} title={text} data-testid="ancestry-line" data-generation={ancestry.generation}>
        <Layers className="size-3.5 shrink-0 text-primary" />
        <span className="truncate">{text}</span>
      </p>
    )
  }
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]", className)} data-testid="ancestry-line" data-generation={ancestry.generation}>
      <Layers className="size-4 shrink-0 text-primary" />
      <span>모델 계보 —</span>
      {segments.map((seg, i) => (
        <span key={i}>
          {i > 0 && "· "}
          {seg.map((p, j) => (
            <Fragment key={j}>
              {p.href ? (
                <Link href={p.href} className={LINK}>
                  {p.text}
                </Link>
              ) : (
                p.text
              )}
            </Fragment>
          ))}
        </span>
      ))}
    </p>
  )
}
