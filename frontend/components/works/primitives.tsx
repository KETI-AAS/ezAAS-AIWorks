import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

// ver2(feat/frontend-ver2)의 works/primitives 꼴 공용 부품을 shadcn components/ui 위에 옮긴 것(0142).
// 이 카드에서는 셸 · 관리자가 쓰는 상태 표(StatusTag)만 둔다. 화면 속 부품(넣는 것 → 받는 것 · 다음 할 일 띠 …)은 화면 카드(0143 ~ 0146)가 필요할 때 더한다.
// 색은 모두 토큰(globals.css)이다 — #hex · oklch 를 적지 않는다(components/works/primitives.test.ts 가 지킨다).

/** 상태 언어 다섯: 중립 · 진행 · 완료 · 주의 · 실패 */
export type Tone = "neutral" | "progress" | "success" | "warning" | "danger"

export const toneClass: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  progress: "bg-secondary text-primary",
  success: "bg-success/12 text-success",
  warning: "bg-warning/18 text-warning-foreground dark:text-warning", // 어두운 모드: 어두운 바탕 위라 밝은 주의 색을 글자로(0142 검증 알릴 것 A)
  danger: "bg-destructive/10 text-destructive",
}

export const dotClass: Record<Tone, string> = {
  neutral: "bg-muted-foreground/60",
  progress: "bg-primary animate-pulse",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
}

/** 색 점 + 글자로 상태를 말하는 알약. 색만으로 뜻을 나르지 않는다(글자가 늘 같이 있음). */
export function StatusTag({
  tone,
  children,
  size = "md",
  className,
}: {
  tone: Tone
  children: React.ReactNode
  size?: "md" | "lg"
  className?: string
}) {
  return (
    <Badge
      data-tone={tone}
      className={cn(
        "h-auto gap-2 rounded-full border-transparent font-medium",
        size === "lg" ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-1 text-[13px]",
        toneClass[tone],
        className,
      )}
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dotClass[tone])} />
      {children}
    </Badge>
  )
}
