"use client"

import { Loader2 } from "lucide-react"
import { useEffect, useState } from "react"

import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { JobRow } from "@/components/deploy-engine/jobs/job-row"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { chipSummary, runningOf } from "@/lib/jobs/activity-store"

// 머리띠의 상태 칩: 진행 중인 일이 있을 때만 보인다(없으면 아무것도 그리지 않는다).
// 하나뿐이면 그 일의 이름 · 경과, 여럿이면 「진행 중 n」. 누르면 진행 중 목록 — 눌러 그 일의 화면으로 간다.
// 경과는 일이 시작한 때(startedAt)에서 세므로 어느 화면에서나 같은 값이다. 끝난 일은 알림 종에 남는다.
export function ActivityChip() {
  const { jobs } = useBackgroundJobs()
  const running = runningOf(jobs)
  const active = running.length > 0
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])

  const summary = chipSummary(jobs, now)
  if (!summary) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            data-testid="activity-chip"
            aria-label={`진행 중인 일 ${summary.count} 개 보기`}
            className="max-w-[16rem] gap-1.5"
          />
        }
      >
        <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
        <span className="truncate sm:hidden">{summary.count}</span>
        <span className="hidden truncate sm:inline">{summary.text}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">진행 중인 일 {summary.count} 개</p>
          <p className="text-xs text-muted-foreground">다른 화면으로 가도 계속 진행됩니다 · 눌러서 그 일의 화면으로</p>
        </div>
        <div className="max-h-80 overflow-y-auto py-1" data-testid="activity-chip-list">
          {running.map((job) => (
            <JobRow key={job.id} job={job} now={now} />
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
