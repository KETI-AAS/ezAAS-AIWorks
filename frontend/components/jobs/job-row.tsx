"use client"

import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react"
import Link from "next/link"

import { type BackgroundJob, describeJob, formatElapsed, formatRelativeTime } from "@/lib/background-jobs"
import { startedAtOf } from "@/lib/jobs/activity-store"
import { cn } from "@/lib/utils"

// 알림 종과 위 띠 칩이 함께 쓰는 한 줄. now 를 주면 진행 중인 일에 경과 시간을 보인다(칩).
// 일의 링크는 그 일의 화면으로 가는 것이라 떠나기 확인 대화를 거치지 않는다(data-leave-guard="skip").
export function JobRow({ job, now }: { job: BackgroundJob; now?: number }) {
  const className = "flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
  const when =
    now !== undefined && job.status === "running"
      ? `경과 ${formatElapsed(now - startedAtOf(job))}`
      : formatRelativeTime(job.updatedAt)
  const body = (
    <>
      <JobStatusIcon status={job.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={cn("text-sm font-medium", job.status === "needs_review" && "text-[color:var(--reg-warn-fg)]")}>{describeJob(job)}</p>
        <p className="truncate text-xs text-muted-foreground">{job.title}</p>
        <p className="text-[11px] text-muted-foreground/70">{when}</p>
      </div>
    </>
  )
  return job.href ? (
    <Link href={job.href} className={className} data-testid="job-link" data-job-id={job.id} data-leave-guard="skip">
      {body}
    </Link>
  ) : (
    <div className={className} data-job-id={job.id}>{body}</div>
  )
}

function JobStatusIcon({ status }: { status: BackgroundJob["status"] }) {
  if (status === "running") {
    return <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
  }
  if (status === "completed") {
    return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
  }
  if (status === "needs_review") {
    return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[color:var(--reg-warn-fg)]" data-testid="job-needs-review-icon" />
  }
  return <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
}
