"use client"

import { Layers } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { MANAGE_NAV, MAIN_NAV, isNavActive, type NavItem } from "@/components/app-nav"
import { HeaderAuth } from "@/components/auth/header-auth"
import { ActivityChip } from "@/components/jobs/activity-chip"
import { JobNotificationBell } from "@/components/jobs/job-notification-bell"
import { ThemeToggle } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"

// 메뉴는 넷(홈 · AI 찾아보기 · 자산 등록 · 내 데이터로 학습) + 오른쪽 「관리」(0143). 주소는 사이드바 때와 같다(항목 표는 app-nav.ts).
// 1280 px(xl) 부터 가로 메뉴가 머리띠 안에, 그보다 좁으면 같은 넷이 머리띠 아래 줄로 내려온다(단추 뒤에 숨기지 않는다).
// 관리 · 상태 칩(진행 중인 일이 있을 때만) · 종 · 테마 · 로그인은 오른쪽.

/** 메뉴 한 칸. 지금 있는 곳은 아래쪽 굵은 줄과 aria-current 로 표시한다. */
function NavLink({ item, className }: { item: NavItem; className?: string }) {
  const pathname = usePathname()
  const active = isNavActive(pathname, item)
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex shrink-0 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {item.label}
      {active && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-primary" />}
    </Link>
  )
}

function Brand() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="AAS AIWorks 홈">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Layers className="size-[18px]" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[15px] font-bold tracking-tight">AAS AIWorks</span>
        <span className="hidden text-xs text-muted-foreground sm:block">AI 모델 탐색 플랫폼</span>
      </span>
    </Link>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 px-4 md:px-8">
          <div className="flex h-16 items-center">
            <Brand />
          </div>
          {/* 넓은 화면: 머리띠 가운데. 좁은 화면: 줄바꿈으로 아래 줄(order-last) — 가로로 넘치면 밀어서 본다 */}
          <nav
            aria-label="주 메뉴"
            data-testid="main-nav"
            className="order-last -mx-4 flex h-11 w-[calc(100%+2rem)] items-stretch overflow-x-auto border-t border-border px-1 md:-mx-8 md:w-[calc(100%+4rem)] md:px-5 xl:order-none xl:mx-0 xl:h-16 xl:w-auto xl:border-t-0 xl:px-0"
          >
            {MAIN_NAV.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </nav>
          <div className="ml-auto flex h-16 items-center gap-1 sm:gap-2">
            <NavLink item={MANAGE_NAV} className="h-9 rounded-md px-2.5 hover:bg-muted [&>span]:hidden aria-[current=page]:bg-secondary aria-[current=page]:text-primary" />
            <ActivityChip />
            <JobNotificationBell />
            <ThemeToggle />
            <HeaderAuth />
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  )
}
