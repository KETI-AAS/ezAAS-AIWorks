import Link from "next/link"

import { BROWSE_TABS, type BrowseTabKey } from "@/components/app-nav"
import { cn } from "@/lib/utils"

// 「AI 찾아보기」 한 화면의 탭 셋(0143). 탭은 목록 주소(/models · /datasets · /pairs)로 가는 링크라
// 각 주소로 바로 들어와도 그 탭이 켜지고, 탭을 누르면 주소가 바뀐다. 왼쪽 필터 · 올린 것 줄 · 견본 띠는 각 목록 페이지의 몫이다.
export function BrowseTabs({ active }: { active: BrowseTabKey }) {
  return (
    <div className="border-b border-border bg-card" data-testid="browse-frame">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-end gap-x-6 gap-y-1 px-4 pt-4 md:px-8">
        <p className="pb-2.5 text-sm font-semibold text-foreground">AI 찾아보기</p>
        <nav aria-label="찾아보기 탭" data-testid="browse-tabs" className="flex gap-1">
          {BROWSE_TABS.map((tab) => {
            const on = tab.key === active
            return (
              <Link
                key={tab.key}
                href={tab.href}
                data-testid={`browse-tab-${tab.key}`}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative px-4 pb-2.5 text-sm font-medium whitespace-nowrap transition-colors",
                  on ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {on && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-primary" />}
              </Link>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
