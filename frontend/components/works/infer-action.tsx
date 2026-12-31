import Link from "next/link"

import type { InferenceEntry } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { inferenceView } from "@/lib/works/inference-entry"

/** 추론으로 들어가는 단추. 판정이 「준비 안 됨」 이면 꺼지고 까닭을 title 로 갖는다. */
export function InferAction({
  href,
  entry,
  className,
  children,
}: {
  href: string
  entry: InferenceEntry | null | undefined
  className: string
  children: React.ReactNode
}) {
  const view = inferenceView(entry)
  if (view && !view.ready) {
    return (
      <button type="button" disabled title={view.reason ?? undefined} className={cn(className, "cursor-not-allowed opacity-50")}>
        {children}
      </button>
    )
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}

/** 「추론 가능」 · 「추론 준비 안 됨」 배지. 판정이 없으면 그리지 않는다. */
export function InferBadge({ entry, size = "sm" }: { entry: InferenceEntry | null | undefined; size?: "sm" | "md" }) {
  const view = inferenceView(entry)
  if (!view) return null
  return (
    <span
      className={cn(
        "inline-flex items-center self-center rounded-full font-semibold",
        size === "md" ? "px-3 py-1.5 text-sm" : "px-2.5 py-1 text-[13px]",
        view.ready ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      {view.label}
    </span>
  )
}
