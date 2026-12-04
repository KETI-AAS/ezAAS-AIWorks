"use client"

import { Activity, AlertTriangle, LoaderCircle, Power } from "lucide-react"
import { useEffect, useState } from "react"

import type { Serving } from "@/hooks/use-model-serving"
import { servingFailureMessage } from "@/lib/de/messages"
import { elapsedSeconds } from "@/lib/inference/run-machine"
import { prepareView, type PrepareWait } from "@/lib/inference/prepare-text"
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
  detail = null,
}: {
  serving: Serving | null
  loadError: string | null
  connected: boolean
  // 추론할 수 없는 판(계약을 못 읽음)이면 false — 꺼진 모델 글에 「누르면 켜집니다」 를 붙이지 않는다.
  canRun?: boolean
  // 제목 아래 한 줄(예 「프레임워크 · 알고리즘」). 실패 까닭이 있으면 그 글이 먼저다.
  detail?: string | null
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
  const sub = (failed ? servingFailureMessage(serving?.error_code) : connected ? loadError : null) ?? detail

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
        {sub ? (
          // 엔진이 준 이름(프레임워크 · 알고리즘)은 자료라서 고정폭으로 둔다.
          <p className={"mt-0.5 text-xs text-muted-foreground" + (sub === detail ? " font-mono" : "")} data-testid={sub === detail ? "engine-line" : undefined}>
            {sub}
          </p>
        ) : null}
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
  wait: PrepareWait | null
  startedAt: number | null
  uploading?: boolean
}) {
  const seconds = useElapsedSeconds(startedAt)
  const view = prepareView(wait, seconds, uploading)
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4" data-testid="preparing" role="status">
      <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
      <div className="min-w-0">
        <p className="text-sm font-medium">{view.title}</p>
        {view.body ? <p className="mt-0.5 text-sm text-muted-foreground">{view.body}</p> : null}
        {view.elapsed ? <p className="mt-1 text-xs text-muted-foreground">{view.elapsed}</p> : null}
        {view.slow ? <p className="mt-1 text-xs text-muted-foreground">{view.slow}</p> : null}
      </div>
    </div>
  )
}

// 실패 알림. 우리 글이 앞이고, 엔진이 준 코드와 원문은 접어 둔다(엔진 날값을 글에 끼우지 않는다).
export function DeError({ error }: { error: { code: string; message: string; detail?: string | null } }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4" data-testid="de-error" role="alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0">
        <p className="text-sm font-medium">{error.message}</p>
        <details className="mt-1 text-xs text-muted-foreground" data-testid="de-error-more">
          <summary className="cursor-pointer">엔진이 준 까닭</summary>
          {error.detail ? (
            <p className="mt-1 break-words font-mono" data-testid="de-error-detail">
              {error.detail}
            </p>
          ) : null}
          <p className="mt-1 font-mono">{error.code}</p>
        </details>
      </div>
    </div>
  )
}
