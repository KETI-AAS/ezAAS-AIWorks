"use client"

import { Layers, Menu } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { NAV, isNavActive } from "@/components/app-nav"
import { HeaderAuth } from "@/components/auth/header-auth"
import { ActivityChip } from "@/components/jobs/activity-chip"
import { JobNotificationBell } from "@/components/jobs/job-notification-bell"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

// 틀은 v1(982659c) 그대로다 — 왼쪽 메뉴(좁은 화면은 「메뉴 열기」 서랍) + 위 띠.
// 위 띠 오른쪽의 상태 칩(진행 중인 일이 있을 때만) · 종은 그 뒤에 더한 기능이라 그대로 둔다.

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()

  return (
    <nav aria-label="주 메뉴" data-testid="main-nav" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = isNavActive(pathname, item)
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1 whitespace-nowrap">{item.label}</span>
            {item.badge && (
              <Badge
                aria-hidden
                className="h-5 shrink-0 rounded-full border-primary/20 bg-primary/10 px-2 text-[10px] font-semibold text-primary"
              >
                {item.badge}
              </Badge>
            )}
          </Link>
        )
      })}
    </nav>
  )
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-1" aria-label="AAS AIWorks 홈">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Layers className="size-5" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold">AAS AIWorks</span>
        <span className="text-xs text-muted-foreground">AI 모델 탐색 플랫폼</span>
      </span>
    </Link>
  )
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="pt-2">
        <Brand />
      </div>
      <div className="flex-1">
        <p className="px-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground">메뉴</p>
        <NavLinks onNavigate={onNavigate} />
      </div>
    </div>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="min-h-svh bg-background">
      {/* 넓은 화면의 왼쪽 메뉴 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border bg-sidebar md:block">
        <SidebarBody />
      </aside>

      <div className="flex min-h-svh flex-col md:pl-64">
        {/* 위 띠 */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-border bg-background/80 px-3 backdrop-blur-md sm:gap-4 sm:px-4 md:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={<Button variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label="메뉴 열기" />}
              >
                <Menu data-icon="inline-start" />
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-0">
                <SheetTitle className="sr-only">메뉴</SheetTitle>
                <SidebarBody onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <span className="truncate text-sm font-medium text-muted-foreground md:hidden">
              AAS AIWorks
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <ActivityChip />
            <JobNotificationBell />
            <ThemeToggle />
            <HeaderAuth />
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  )
}
