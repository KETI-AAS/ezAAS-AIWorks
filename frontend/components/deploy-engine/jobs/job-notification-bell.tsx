"use client"

import { Bell } from "lucide-react"

import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { JobRow } from "@/components/deploy-engine/jobs/job-row"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function JobNotificationBell() {
  const { jobs, unreadCount, engineError, markAllRead } = useBackgroundJobs()

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) markAllRead()
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" aria-label="알림" className="relative" />
        }
      >
        <Bell className="size-5" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white">
            {unreadCount}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">알림</p>
          <p className="text-xs text-muted-foreground">학습 · 추론 · 추론 준비 작업의 진행 상태입니다</p>
          {engineError ? (
            <p role="status" data-testid="engine-jobs-error" className="mt-1 text-xs text-destructive">
              AI 엔진 작업 목록을 읽지 못했습니다: {engineError}
            </p>
          ) : null}
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {jobs.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              진행 중인 작업이 없습니다
            </p>
          ) : (
            jobs.map((job) => <JobRow key={job.id} job={job} />)
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
