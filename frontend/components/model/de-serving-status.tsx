"use client"

import { Activity, AlertTriangle, LoaderCircle, Power } from "lucide-react"

import type { Serving } from "@/hooks/use-model-serving"
import { messageForError } from "@/lib/de/messages"

const BY_STATE: Record<string, string> = {
  off: "모델이 꺼져 있습니다. 실행하면 켜집니다",
  waking: "모델을 켜는 중입니다",
  on: "모델이 켜져 있습니다",
  sleeping: "모델을 끄는 중입니다",
  failed: "모델을 켜지 못했습니다",
}

export function DeServingStatus({
  serving,
  loadError,
  detail,
}: {
  serving: Serving | null
  loadError: string | null
  detail: string
}) {
  const state = serving?.state
  const busy = state === "waking" || state === "sleeping"
  const failed = state === "failed"
  const title = loadError
    ? "모델 상태를 읽지 못했습니다"
    : state
      ? (BY_STATE[state] ?? `모델 상태: ${state}`)
      : "모델 상태를 읽는 중입니다"
  const sub = failed
    ? messageForError(serving?.error_code ?? undefined, 500)
    : loadError || detail

  return (
    <div className="flex min-w-0 items-center gap-3" data-testid="serving-status" data-state={state ?? "unknown"}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        {busy || (!state && !loadError) ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : failed ? (
          <AlertTriangle className="size-4 text-destructive" />
        ) : state === "on" ? (
          <Activity className="size-4" />
        ) : (
          <Power className="size-4" />
        )}
      </span>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
      </div>
    </div>
  )
}
