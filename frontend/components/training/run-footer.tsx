"use client"

import { ArrowLeft, Play, Square } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import type { SubmitMessage } from "@/hooks/use-train-submit"
import type { Blocked } from "@/lib/training/blocked-reason"
import { cancelTrainRun } from "@/lib/de/client"

import { RunBlocked } from "./run-blocked"

function SubmitError({ msg }: { msg: SubmitMessage }) {
  return (
    <div className="flex flex-col gap-1 text-sm text-destructive" data-testid="train-submit-error">
      <p>{msg.text}</p>
      {msg.code && (
        <p>
          오류 코드 <code data-testid="train-submit-error-code">{msg.code}</code>
        </p>
      )}
      {msg.deMessage && <p>엔진이 보낸 문구: {msg.deMessage}</p>}
    </div>
  )
}

// 아래 단추 줄: 왼쪽 이전 단계 · 오른쪽 도는 중이면 학습 중지, 아니면 학습 시작 · 그 아래 제출 오류.
export function RunFooter({
  running,
  busy,
  blocked,
  jobId,
  message,
  onSubmit,
  onBack,
}: {
  running: boolean
  busy: boolean
  blocked: Blocked | null
  jobId: number | null
  message: SubmitMessage | null
  onSubmit: () => void
  onBack: () => void
}) {
  const [cancelMsg, setCancelMsg] = useState<string | null>(null)
  async function cancel() {
    if (jobId === null) return
    const r = await cancelTrainRun(jobId)
    setCancelMsg(r.kind === "ok" ? null : r.message)
  }
  return (
    <div className="flex flex-col gap-2 border-t border-border px-5 py-5">
      {!running && blocked !== null && <RunBlocked blocked={blocked} onStep1={onBack} />}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" data-testid="train-prev" onClick={onBack} disabled={running}>
          <ArrowLeft className="size-4" />
          이전 단계
        </Button>
        {running ? (
          <div className="flex items-center gap-2">
            {cancelMsg && <span className="text-sm text-destructive">{cancelMsg}</span>}
            <Button type="button" variant="destructive" data-testid="train-cancel" onClick={() => void cancel()}>
              <Square className="size-4" />
              학습 중지
            </Button>
          </div>
        ) : (
          <Button type="button" size="lg" data-testid="train-submit" disabled={blocked !== null} onClick={onSubmit} className="sm:min-w-56">
            <Play className="size-4" />
            {busy ? "시작하는 중…" : "학습 시작"}
          </Button>
        )}
      </div>
      {message && <SubmitError msg={message} />}
    </div>
  )
}
