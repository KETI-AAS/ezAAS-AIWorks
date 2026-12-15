"use client"

import { Activity, AlertTriangle, LoaderCircle, Power } from "lucide-react"
import { useEffect, useState } from "react"

import type { Serving } from "@/hooks/use-model-serving"
import { servingFailureMessage } from "@/lib/deploy-engine/messages"
import { elapsedSeconds } from "@/lib/inference/run-machine"
import { servingOffText } from "@/lib/inference/workbench-text"

const BY_STATE: Record<string, string> = {
  waking: "모델을 켜는 중입니다",
  on: "모델이 켜져 있습니다",
  sleeping: "모델을 끄는 중입니다",
  failed: "모델을 켜지 못했습니다",
}

export function ServingStatus({
  serving,
  loadError,
  connected,
  canRun = true,
}: {
  serving: Serving | null
  loadError: string | null
  connected: boolean
  // 추론할 수 없는 판(계약을 못 읽음)이면 false — 꺼진 모델 글에 「누르면 켜집니다」 를 붙이지 않는다.
  canRun?: boolean
}) {
  const state = serving?.state
  const busy = state === "waking" || state === "sleeping"
  const failed = state === "failed"
  const title = !connected
    ? "AI 엔진에 연결되지 않았습니다"
    : loadError
      ? "모델 상태를 읽지 못했습니다"
      : state
        ? state === "off"
          ? servingOffText(canRun)
          : (BY_STATE[state] ?? `모델 상태: ${state}`)
        : "모델 상태를 읽는 중입니다"
  const sub = failed ? servingFailureMessage(serving?.error_code) : connected ? loadError : null

  return (
    <div
      className="flex min-w-0 items-center gap-3"
      data-testid="serving-status"
      data-state={connected ? (state ?? "unknown") : "unbound"}
    >
      <span
        className={
          "flex size-9 shrink-0 items-center justify-center rounded-full " +
          (failed
            ? "bg-destructive/10 text-destructive"
            : state === "on"
              ? "bg-success/15 text-success"
              : busy
                ? "bg-info/15 text-info"
                : "bg-muted text-muted-foreground")
        }
      >
        {connected && (busy || (!state && !loadError)) ? (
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
        {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
      </div>
    </div>
  )
}

// 시작 시각에서 지금(또는 끝난 시각)까지 실제로 흐른 초. 진행률처럼 꾸미지 않는다.
export function useElapsedSeconds(startedAt: number | null, endedAt: number | null = null) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    if (endedAt !== null) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [endedAt])
  return elapsedSeconds(startedAt, endedAt, now ?? startedAt ?? 0)
}

export function PreparingNotice({
  wait,
  startedAt,
  uploading = false,
}: {
  wait: { code: string; message: string } | null
  startedAt: number | null
  uploading?: boolean
}) {
  const seconds = useElapsedSeconds(startedAt)
  const warming = wait?.code.startsWith("inference.model_") ?? false
  const title = uploading ? "파일을 올리는 중입니다" : warming ? "모델이 준비 중입니다" : wait ? "다시 시도하는 중입니다" : "보내는 중입니다"
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4" data-testid="preparing" role="status">
      <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {wait ? <p className="mt-0.5 text-sm text-muted-foreground">{wait.message}</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">
          경과 <span className="font-mono">{seconds}</span>초
          {warming && seconds >= 60 ? " · 오래 걸리고 있습니다. 모델을 끄거나 켜는 데 몇 분이 걸릴 수 있습니다." : ""}
        </p>
      </div>
    </div>
  )
}

export function DeployEngineError({ error }: { error: { code: string; message: string; detail?: string | null } }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4" data-testid="de-error" role="alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0">
        <p className="text-sm font-medium">{error.message}</p>
        {error.detail ? (
          <p className="mt-1 break-words text-sm" data-testid="de-error-detail">
            AI 엔진: {error.detail}
          </p>
        ) : null}
        <p className="mt-1 font-mono text-xs text-muted-foreground">{error.code}</p>
      </div>
    </div>
  )
}
