"use client"

import { Activity, AlertTriangle, LoaderCircle, Power } from "lucide-react"
import { useEffect, useState } from "react"

import type { Serving } from "@/hooks/use-model-serving"
import { servingFailureMessage } from "@/lib/de/messages"
import { elapsedSeconds } from "@/lib/inference/run-machine"
import { expectedTotalSeconds, prepareView, type PrepareWait } from "@/lib/inference/prepare-text"
import { hasWakeStory, stepText, tookSeconds, type WakeStep } from "@/lib/inference/wake-steps"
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
  // 처음 값 하나로 고정한다. 뒤에 오는 Retry-After 는 남은 시간이다.
  const [total, setTotal] = useState<number | null>(null)
  useEffect(() => {
    if (startedAt === null) return
    setTotal((prev) => prev ?? expectedTotalSeconds(wait, (Date.now() - startedAt) / 1000))
  }, [wait, startedAt])
  const view = prepareView(wait, seconds, uploading, total)
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4" data-testid="preparing" role="status">
      <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{view.title}</p>
        {view.body ? <p className="mt-0.5 text-sm text-muted-foreground">{view.body}</p> : null}
        {view.elapsed ? <p className="mt-1 text-xs text-muted-foreground">{view.elapsed}</p> : null}
        {view.slow ? <p className="mt-1 text-xs text-muted-foreground">{view.slow}</p> : null}
        {wait?.code === "inference.model_waking" && total !== null ? <ExpectedBar seconds={seconds} total={total} /> : null}
      </div>
    </div>
  )
}

// 예상 시간 대비 지난 시간. 진행률이 아니라 시간 비교라고 글로 함께 적는다.
export function ExpectedBar({ seconds, total }: { seconds: number; total: number }) {
  const over = seconds > total
  const percent = Math.min(100, Math.round((seconds / total) * 100))
  return (
    <div className="mt-2" data-testid="wake-bar" data-over={over ? "yes" : "no"}>
      <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-muted" role="meter" aria-label="예상 시간 대비 지난 시간" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(seconds, total)}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{over ? `예상 ${total}초를 넘겼습니다` : `예상 ${total}초 중 ${seconds}초`}</p>
    </div>
  )
}

// 켜는 단계 기록. 기본은 펼침이고, 켜는 중 · 실패가 있었을 때만 보인다.
export function WakeSteps({ steps, now }: { steps: readonly WakeStep[]; now?: number }) {
  if (!hasWakeStory(steps)) return null
  return (
    <details className="rounded-md border border-border bg-card px-3 py-2" data-testid="wake-steps" open>
      <summary className="cursor-pointer text-sm font-medium">모델 켜기 기록</summary>
      <ol className="mt-2 flex flex-col gap-1">
        {steps.map((step, i) => (
          <li
            key={`${i}-${step.state}-${step.at}`}
            className={"text-xs " + (step.state === "failed" ? "font-medium text-destructive" : "text-muted-foreground")}
            data-testid="wake-step"
            data-state={step.state}
          >
            {stepText(step, tookSeconds(steps, i), undefined, now)}
          </li>
        ))}
      </ol>
    </details>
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
