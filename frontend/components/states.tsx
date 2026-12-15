"use client"

import { AlertCircle, Inbox, RotateCw } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

// 목록 · 결과 자리의 세 가지 상태를 한 모양으로 보인다.
//   불러오는 중 → LoadingState (내용 모양의 회색 틀. 화면 읽기에는 label 을 읽어 준다)
//   불러오지 못함 → ErrorState (오류 상자 + 다시 시도)
//   비어 있음 → EmptyState (아이콘 · 제목 · 설명)
// 입력 칸 바로 아래의 검사 문구(필수 · 형식 오류)는 여기에 넣지 않는다 — 칸 옆 한 줄 글이 맞다.

export function LoadingState({
  label = "불러오는 중",
  rows = 3,
  variant = "rows",
  className,
  testId,
}: {
  /** 화면 읽기용 글. 회색 틀 아래에 작게도 보인다. */
  label?: string
  rows?: number
  /** rows = 줄 목록 · 표, cards = 카드 목록, line = 한 줄 */
  variant?: "rows" | "cards" | "line"
  className?: string
  testId?: string
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" data-testid={testId} className={cn("flex flex-col gap-2", className)}>
      {variant === "line" ? (
        <Skeleton className="h-4 w-48" />
      ) : variant === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-8 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5" style={{ width: `${70 - ((i * 17) % 30)}%` }} />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))
      )}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export function ErrorState({
  title = "불러오지 못했습니다",
  message,
  onRetry,
  retryLabel = "다시 시도",
  className,
  testId,
  children,
}: {
  title?: string
  message?: React.ReactNode
  /** 있으면 「다시 시도」 단추를 단다 */
  onRetry?: () => void
  retryLabel?: string
  className?: string
  testId?: string
  children?: React.ReactNode
}) {
  return (
    <Alert variant="destructive" data-testid={testId} className={className}>
      <AlertCircle />
      <AlertTitle>{title}</AlertTitle>
      {(message || children || onRetry) && (
        <AlertDescription>
          {message}
          {children}
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry} className="mt-2 w-fit text-foreground">
              <RotateCw data-icon="inline-start" />
              {retryLabel}
            </Button>
          )}
        </AlertDescription>
      )}
    </Alert>
  )
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
  testId,
}: {
  title: string
  description?: React.ReactNode
  icon?: React.ReactNode
  action?: React.ReactNode
  className?: string
  testId?: string
}) {
  return (
    <Empty data-testid={testId} className={cn("border border-dashed py-10", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon ?? <Inbox />}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}
