"use client"

import { useState } from "react"

import { jobLogNote } from "@/components/inference/job-log-note"
import { OutputLinesView } from "@/components/jobs/output-lines-view"
import { useJobOutput } from "@/hooks/use-job-output"

// 「엔진 기록 줄」 접힘. 큰 추론 잡의 프로그램 출력 줄을 엔진 그대로 보인다.
// 펼쳤을 때만 연결한다 — 진행 알림 흐름과 합쳐 잡 하나에 흐름이 둘 이상 열리지 않게.
// jobId 가 null 이면 바로 끝난 추론이라 기록 줄이 없다(엔진이 잡에만 남긴다).
export function JobLog({ jobId }: { jobId: number | null }) {
  const [open, setOpen] = useState(false)
  const { lines, dropped, truncated, scope, phase, error } = useJobOutput("inference-jobs", jobId, open)
  const note = jobLogNote(scope, jobId, phase)

  return (
    <details
      className="rounded-md border border-border bg-card px-3 py-2"
      data-testid="job-log"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">엔진 기록 줄</summary>
      {open && (
        <div className="mt-2 flex min-w-0 flex-col gap-1">
          {note.none ? (
            <p className="text-xs text-muted-foreground" data-testid="job-log-none">
              {note.none}
            </p>
          ) : (
            <>
              {note.scope && (
                <p className="text-xs text-muted-foreground" data-testid="job-log-scope">
                  {note.scope}
                </p>
              )}
              {error && (
                <p className="text-xs text-destructive" role="status" data-testid="job-log-error">
                  기록 줄을 읽지 못했습니다. {error}
                </p>
              )}
              {lines.length === 0 ? (
                <p className="text-xs text-muted-foreground/70" data-testid="job-log-empty">
                  {note.empty}
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground" data-testid="job-log-count">
                    {lines.length}줄{truncated && dropped > 0 ? ` · 가운데 ${dropped}줄 생략` : ""}
                  </p>
                  <OutputLinesView lines={lines} dropped={dropped} testIdPrefix="job-log" ariaLabel="엔진 기록 줄" />
                </>
              )}
            </>
          )}
        </div>
      )}
    </details>
  )
}
