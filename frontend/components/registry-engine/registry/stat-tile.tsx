import { TEXT } from "@/components/registry-engine/registry/detail-text"
import { cn } from "@/lib/utils"

export function StatTile({
  label,
  value,
  suffix,
  hint,
  accent,
}: {
  label: string
  value: string | number
  suffix?: string
  hint?: string
  accent?: boolean
}) {
  const valueText = String(value)

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 overflow-hidden rounded-xl border border-border bg-card p-4",
        accent && "border-primary/30 bg-primary/5",
      )}
    >
      <span className={cn("truncate whitespace-nowrap", TEXT.key)}>
        {label}
      </span>
      <span className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
        <span
          className={cn(
            // 칸마다 크기가 달라지지 않게 한 크기(긴 값은 말줄임 · 커서를 대면 전체)
            "min-w-0 truncate text-lg font-semibold tracking-tight tabular-nums",
            accent && "text-primary",
          )}
          title={valueText}
        >
          {value}
        </span>
        {suffix && (
          <span className={cn("shrink-0", TEXT.key)}>{suffix}</span>
        )}
      </span>
      {hint && (
        <span className={cn("truncate whitespace-nowrap", TEXT.key)}>
          {hint}
        </span>
      )}
    </div>
  )
}

/** 키-값 한 줄. 글씨 기준은 detail-text.tsx 한 곳이다. */
export { KeyValueRow as InfoRow } from "@/components/registry-engine/registry/detail-text"
