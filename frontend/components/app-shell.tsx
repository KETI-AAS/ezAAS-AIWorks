"use client"

import { Boxes, Brain, Database, FilePlus2, Home, Layers, Link2, Menu, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { HeaderAuth } from "@/components/auth/header-auth"
import { JobNotificationBell } from "@/components/jobs/job-notification-bell"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

// 메뉴 항목 · 주소는 사이드바 때와 같다(0142). 모양만 위 가로 메뉴로 바뀌었다.
const nav = [
  { label: "Home", href: "/", icon: Home },
  { label: "AI Asset Pairs", href: "/pairs", icon: Link2 },
  { label: "AI Dataset", href: "/datasets", icon: Database },
  { label: "AI Model", href: "/models", icon: Boxes },
  { label: "AI Training", href: "/training", icon: Brain, badge: "New" },
  { label: "AI 자산 등록", href: "/register", icon: FilePlus2 },
  { label: "Admin", href: "/admin", icon: ShieldCheck },
]

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href)
}

function NewBadge({ children }: { children: React.ReactNode }) {
  return (
    <Badge className="h-5 shrink-0 rounded-full border-primary/20 bg-primary/10 px-2 text-[10px] font-semibold uppercase tracking-wide text-primary">
      {children}
    </Badge>
  )
}

/** 큰 화면 — 위 가로 메뉴. 지금 있는 곳은 아래쪽 굵은 줄로 표시한다. */
function TopNav() {
  const pathname = usePathname()

  return (
    <nav aria-label="주 메뉴" className="hidden h-full items-stretch gap-0.5 xl:flex">
      {nav.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center gap-2 px-3 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
            {item.badge && <NewBadge>{item.badge}</NewBadge>}
            {active && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-primary" />}
          </Link>
        )
      })}
    </nav>
  )
}

/** 좁은 화면 — 오른쪽에서 열리는 목록(단추는 머리띠 오른쪽). */
function MobileNav({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname()

  return (
    <nav aria-label="모바일 메뉴" className="flex flex-col gap-1">
      {nav.map((item) => {
        const active = isActive(pathname, item.href)
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-3 text-base font-medium transition-colors",
              active ? "bg-secondary text-primary" : "text-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.badge && <NewBadge>{item.badge}</NewBadge>}
          </Link>
        )
      })}
    </nav>
  )
}

function Brand() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="ezAAS Works 홈">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Layers className="size-[18px]" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[15px] font-bold tracking-tight">ezAAS Works</span>
        <span className="hidden text-xs text-muted-foreground sm:block">AI 모델 탐색 플랫폼</span>
      </span>
    </Link>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-4 md:px-8">
          <Brand />
          <TopNav />
          <div className="ml-auto flex items-center gap-2">
            <JobNotificationBell />
            <ThemeToggle />
            <HeaderAuth />
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={<Button variant="ghost" size="icon" className="xl:hidden" aria-label="메뉴 열기" />}
              >
                <Menu data-icon="inline-start" />
              </SheetTrigger>
              <SheetContent side="right" className="w-72 p-6">
                <SheetTitle className="mb-4">메뉴</SheetTitle>
                <MobileNav onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  )
}
