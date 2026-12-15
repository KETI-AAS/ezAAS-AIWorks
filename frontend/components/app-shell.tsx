"use client"

import { Menu } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { HeaderAuth } from "@/components/auth/header-auth"
import { JobNotificationBell } from "@/components/deploy-engine/jobs/job-notification-bell"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { APP_NAME } from "@/lib/brand"
import { cn } from "@/lib/utils"

// 위쪽 가로 메뉴 · 로고 · 바닥 줄은 ezmodel-view(AAS 데이터 표준맵) 머리 줄과 같은 꼴이다.
const nav: { label: string; href: string }[] = [
  { label: "홈", href: "/" },
  { label: "AAS 카탈로그", href: "/aas" },
  { label: "AI 학습 조합", href: "/pairs" },
  { label: "AI 데이터셋", href: "/datasets" },
  { label: "AI 모델", href: "/models" },
  { label: "AI 학습", href: "/training" },
  { label: "AI 자산 등록", href: "/register" },
  { label: "관리", href: "/admin" },
]

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href))

const linkClass = (active: boolean) =>
  cn(
    "whitespace-nowrap rounded-lg border px-3 py-2 text-[15px] font-semibold transition-colors",
    active
      ? "border-[color:var(--signal-line-strong)] bg-[color:var(--signal-card-strong)] text-[color:var(--signal-accent-bright)]"
      : "border-transparent text-muted-foreground hover:text-foreground",
  )

/** ezAAS 로고 + 서비스 이름. 로고 파일은 ezmodel-view 와 같은 public/assets/ezAAS_logo.svg */
function Brand() {
  return (
    <Link href="/" className="flex h-12 shrink-0 items-center gap-3" aria-label={`${APP_NAME} 처음 화면으로 이동`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/ezAAS_logo.svg" alt="ezAAS" className="h-9 w-auto" />
      <span className="hidden h-6 w-px bg-[color:var(--signal-line-strong)] sm:block" aria-hidden />
      <span className="signal-text-gradient hidden whitespace-nowrap text-lg font-bold tracking-tight sm:inline">{APP_NAME}</span>
    </Link>
  )
}

function NavLinks({ vertical, onNavigate }: { vertical?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname()
  return (
    <nav
      aria-label="주 메뉴"
      className={vertical ? "flex flex-col gap-1 p-4" : "no-scrollbar hidden min-w-0 items-center gap-1 overflow-x-auto lg:flex"}
    >
      {nav.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(linkClass(active), vertical ? "py-2.5" : "xl:px-4")}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** 바닥 줄: KETI CI(public/assets/keti_CI.png) · ezAAS 로고 · 저작권. */
function Footer() {
  return (
    <footer className="border-t border-[color:var(--signal-line)] bg-[color:var(--signal-panel)]/80">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row md:px-8">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/keti_CI.png" alt="KETI 한국전자기술연구원" className="h-7 w-auto dark:brightness-0 dark:invert" />
          <span className="h-5 w-px bg-[color:var(--signal-line-strong)]" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/ezAAS_logo.svg" alt="ezAAS" className="h-6 w-auto" />
        </div>
        <p>{new Date().getFullYear()} © KETI. All rights reserved.</p>
      </div>
    </footer>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="signal-backdrop flex min-h-svh flex-col">
      <header className="sticky top-0 z-30 border-b border-[color:var(--signal-line)] bg-[color:var(--signal-panel)]/95 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 lg:gap-6 lg:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="메뉴 열기" />}>
              <Menu data-icon="inline-start" />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetTitle className="sr-only">메뉴</SheetTitle>
              <div className="border-b border-[color:var(--signal-line)] px-4 py-3">
                <Brand />
              </div>
              <NavLinks vertical onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <Brand />
          <NavLinks />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <JobNotificationBell />
            <ThemeToggle />
            <HeaderAuth />
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  )
}
