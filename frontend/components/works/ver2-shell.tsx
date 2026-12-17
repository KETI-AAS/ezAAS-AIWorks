"use client"

import { Menu, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { useAuth } from "@/components/auth/auth-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { HeaderAuth } from "@/components/auth/header-auth"
import { JobNotificationBell } from "@/components/deploy-engine/jobs/job-notification-bell"
import { cn } from "@/lib/utils"

const NAV = [
  { label: "홈", href: "/", match: (p: string) => p === "/" },
  {
    label: "AI 학습 조합",
    href: "/pairs",
    match: (p: string) => p.startsWith("/models") || p.startsWith("/datasets") || p.startsWith("/pairs"),
  },
  { label: "AI 자산 등록", href: "/register", match: (p: string) => p.startsWith("/register") || p.startsWith("/v2") },
  { label: "내 데이터로 학습", href: "/training", match: (p: string) => p.startsWith("/training") },
  { label: "마이페이지", href: "/my", match: (p: string) => p.startsWith("/my") },
]

function Brand() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5 sm:gap-4" aria-label="ezAAS AI Works 홈">
      <Image
        src="/ezAAS_logo.svg"
        alt=""
        width={1168}
        height={312}
        className="h-auto w-[104px] max-w-none shrink-0 object-contain sm:w-[150px]"
      />
      <span aria-hidden="true" className="h-6 w-px bg-border sm:h-8" />
      <span className="whitespace-nowrap text-lg leading-none font-bold tracking-tight text-primary sm:text-[22px]">AI Works</span>
    </Link>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/"
  const [menuOpen, setMenuOpen] = useState(false)

  if (pathname.startsWith("/concepts")) return <>{children}</>

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-8 px-4 md:px-8">
          <Brand />
          <nav aria-label="주 메뉴" className="hidden h-full items-stretch gap-1 lg:flex">
            {NAV.map((item) => {
              const active = item.match(pathname)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center px-3 text-[15px] font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                  {active ? <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-primary" /> : null}
                </Link>
              )
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/admin"
              className={cn(
                "hidden rounded-md px-2.5 py-1.5 text-sm lg:inline-flex",
                pathname.startsWith("/admin") ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              관리
            </Link>
            <JobNotificationBell />
            <HeaderAuth />
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger
                render={
                  <Button variant="ghost" size="icon" className="lg:hidden" aria-label="메뉴 열기">
                    <Menu className="size-5" />
                  </Button>
                }
              />
              <SheetContent side="right" className="w-72 p-6">
                <SheetTitle className="mb-4">메뉴</SheetTitle>
                <nav aria-label="모바일 메뉴" className="flex flex-col gap-1">
                  {[...NAV, { label: "관리", href: "/admin", match: (p: string) => p.startsWith("/admin") }].map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      className={cn(
                        "rounded-lg px-3 py-3 text-base font-medium",
                        item.match(pathname) ? "bg-secondary text-primary" : "text-foreground hover:bg-muted",
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-1 px-4 py-6 text-sm text-muted-foreground md:flex-row md:justify-between md:px-8">
          <span>AI Works · Model Hub 연계 제조 AI 체험 공간</span>
        </div>
      </footer>
    </div>
  )
}
