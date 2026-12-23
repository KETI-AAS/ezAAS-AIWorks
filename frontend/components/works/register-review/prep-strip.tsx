// 추론 준비의 단계 띠: 검사 → 맞대기 → 이미지 짓기 → 시험 실행 → 출력 확인. 순서 · 상태를 글자와 모양으로 같이 보인다(색만으로 가르지 않는다).
// 엔진은 진행률 칸을 주지 않는다 — 막대(progress)는 두지 않고, 하는 중인 칸에 도는 표시만 둔다(12-23 사람: 작업 중인 곳을 그려야 한다).
"use client"

import { AlertTriangle, Check, Circle, Eye, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"

import { TermBubble } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { paceGoal, pacedStages, type StageState, type StageStrip } from "@/lib/register/prep-watch"

const WORD: Record<StageState, string> = { done: "끝남", current: "하는 중", failed: "여기서 멈춤", review: "확인 필요", pending: "기다림" }
const ICON = { done: Check, current: Loader2, failed: AlertTriangle, review: Eye, pending: Circle }

/** 한 칸을 따라 그리는 사이(ms). */
export const PACE_MS = 600
const TONE: Record<StageState, string> = {
  done: "bg-success/10 text-success",
  current: "bg-primary/10 text-primary ring-1 ring-primary/40",
  failed: "bg-destructive/10 text-destructive ring-1 ring-destructive/40",
  review: "bg-warning/15 text-warning-foreground",
  pending: "bg-muted text-muted-foreground",
}

type Props = {
  strip: StageStrip
  /** 「대기 3번째 · 2번째 시도」 */
  queue: string | null
  /** 도는 중인가 — 도는 중이면 지금 단계가 짐작이라는 말을 붙인다 */
  running: boolean
}

/**
 * 띠를 한 칸씩 따라 그리는 훅. pace 가 아니면 엔진이 말한 띠 그대로, 늘 따라잡은 것으로 본다.
 * caughtUp 이 거짓인 동안 결과 칸은 끝난 글(멈춤 · 성공)을 아직 보이지 않는다 — 띠가 멈춘 칸에 닿은 뒤에.
 */
export function usePacedStrip(strip: StageStrip | null, pace: boolean): { strip: StageStrip | null; caughtUp: boolean } {
  const goal = strip ? paceGoal(strip.stages) : 0
  const [shown, setShown] = useState(pace ? 0 : goal)
  useEffect(() => {
    if (!pace) return setShown(goal)
    if (shown >= goal) return
    const t = setTimeout(() => setShown((n) => n + 1), PACE_MS)
    return () => clearTimeout(t)
  }, [pace, goal, shown])
  if (!strip || !pace) return { strip, caughtUp: true }
  return { strip: { ...strip, stages: pacedStages(strip.stages, shown) }, caughtUp: shown >= goal }
}

export function PrepStrip({ strip, queue, running }: Props) {
  const stages = strip.stages
  return (
    <section aria-label="추론 준비 단계" data-prep-strip className="flex flex-col gap-3">
      <ol className="grid gap-2 sm:grid-cols-5">
        {stages.map((stage, i) => {
          const Icon = ICON[stage.state]
          return (
            <li key={stage.key} data-stage={stage.key} data-state={stage.state} aria-current={stage.state === "current" ? "step" : undefined} className={cn("flex min-w-0 flex-col gap-1 rounded-lg px-3 py-2.5", TONE[stage.state])}>
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon aria-hidden className={cn("size-4 shrink-0", stage.state === "current" && "animate-spin")} />
                <span className="tabular-nums">{i + 1}</span>
                <span className="min-w-0 break-words">{stage.name}</span>
                <TermBubble term={stage.name} body={stage.hint} />
              </span>
              <span className="text-sm">{WORD[stage.state]}</span>
              <span className="sr-only">{stage.state === "current" ? " — 진행 중" : ""}</span>
            </li>
          )
        })}
      </ol>
      {queue ? <p className="text-sm font-medium">{queue}</p> : null}
      {running ? (
        <p className="text-sm text-muted-foreground">
          {strip.known ? "지금 단계는 AI 엔진이 남긴 로그로 짐작한 거예요." : "AI 엔진이 단계를 따로 알려 주지 않아요. 로그가 올라오면 지금 단계를 짐작해 보여 드려요."}
        </p>
      ) : null}
      {!running && !strip.known && strip.stages.some((s) => s.state === "pending") && strip.stages.every((s) => s.state === "pending") ? (
        <p className="text-sm text-muted-foreground">어느 단계에서 멈췄는지는 AI 엔진이 알려 주지 않았어요.</p>
      ) : null}
    </section>
  )
}
