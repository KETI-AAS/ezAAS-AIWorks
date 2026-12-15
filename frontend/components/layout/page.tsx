import Link from "next/link"
import { Fragment } from "react"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { cn } from "@/lib/utils"

/** 페이지 폭. 목록 · 탐색은 wide, 상세 · 대시보드는 default, 단계 진행 화면은 medium, 안내 한 장은 narrow. */
const WIDTH = {
  narrow: "max-w-3xl",
  medium: "max-w-5xl",
  default: "max-w-6xl",
  wide: "max-w-7xl",
} as const

export type PageWidth = keyof typeof WIDTH

export type Crumb = { label: string; href?: string }

export function PageBreadcrumb({ items }: { items: Crumb[] }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {items.map((item, i) => (
          <Fragment key={`${item.label}-${i}`}>
            {i > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {item.href && i < items.length - 1 ? (
                <BreadcrumbLink render={<Link href={item.href} />}>{item.label}</BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{item.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

/**
 * 모든 페이지 맨 위의 머리말 띠: 경로 · 제목 · 설명 · 오른쪽 버튼, 그 아래 검색 같은 덧붙임(children).
 * 본문 PageContainer 와 같은 width 를 주면 가장자리가 맞는다.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  breadcrumb,
  actions,
  children,
  width = "default",
  className,
}: {
  /** 제목 위 영문 알약 라벨(ezmodel-view 의 signal-eyebrow 꼴). 예: "AI MODELS" */
  eyebrow?: string
  title: React.ReactNode
  description?: React.ReactNode
  breadcrumb?: Crumb[]
  actions?: React.ReactNode
  children?: React.ReactNode
  width?: PageWidth
  className?: string
}) {
  return (
    <section
      data-slot="page-header"
      className={cn("border-b border-[color:var(--signal-line)] px-4 pt-8 pb-7 md:px-8 md:pt-10 md:pb-8", className)}
    >
      <div className={cn("mx-auto flex w-full flex-col gap-5", WIDTH[width])}>
        {breadcrumb && breadcrumb.length > 0 && <PageBreadcrumb items={breadcrumb} />}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5">
            {eyebrow && <p className="signal-eyebrow">{eyebrow}</p>}
            <h1 className="text-balance text-2xl font-bold tracking-tight md:text-[2rem]">{title}</h1>
            {description && (
              <p className="max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground md:text-base">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children}
      </div>
    </section>
  )
}

/** 머리말 아래 본문 틀: 폭 · 좌우 여백 · 위아래 여백 · 덩어리 사이 간격을 한곳에서 정한다. */
export function PageContainer({
  width = "default",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { width?: PageWidth }) {
  return (
    <div
      data-slot="page-container"
      className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-8 md:px-8 md:py-10", WIDTH[width], className)}
      {...props}
    >
      {children}
    </div>
  )
}
