"use client"

// 학습 결과 아래의 접은 칸: 학습 곡선 · 변수 중요도 · 실제 대 예측 · 크게 틀린 줄(카드 0360, 사람 12-28). 그림은 우리 결과 화면의 부품 그대로다.
// 성공한 학습에만 붙이고, 처음 펼칠 때 읽는다 — 분석 파일은 클 수 있고 결과 화면을 열 때마다 필요하지는 않다.
import { useEffect, useState } from "react"

import { AnalysisBlock, hasAnalysis } from "@/components/works/training-steps/analysis-block"
import { CurveCard } from "@/components/works/training-steps/run-detail"
import { chartOf } from "@/lib/training/curve"
import { loadRunAnalysis, type RunAnalysis } from "@/lib/training/run-analysis"

export function TrainRunAnalysis({ jobId }: { jobId: number }) {
  const [open, setOpen] = useState(false)
  const [got, setGot] = useState<{ of: number; value: RunAnalysis } | null>(null)
  const value = got?.of === jobId ? got.value : null
  const wanted = open && value === null
  useEffect(() => {
    if (!wanted) return
    let alive = true
    void loadRunAnalysis(jobId).then((r) => {
      if (alive) setGot({ of: jobId, value: r })
    })
    return () => {
      alive = false
    }
  }, [wanted, jobId])
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="min-w-0 border-t border-border pt-3" data-testid="train-analysis">
      <summary className="cursor-pointer text-sm font-semibold">학습 결과 분석 — 학습 곡선 · 변수 중요도</summary>
      {open ? (
        <div className="mt-3 flex min-w-0 flex-col gap-6">
          <RunAnalysisView value={value} />
        </div>
      ) : null}
    </details>
  )
}

/** null = 읽는 중. */
export function RunAnalysisView({ value }: { value: RunAnalysis | null }) {
  if (!value) return <p role="status" className="text-sm text-muted-foreground">분석 결과를 읽고 있어요.</p>
  if (!chartOf(value.train, value.valid) && !hasAnalysis(value.analysis))
    return <p role="status" className="text-sm text-muted-foreground">보여 줄 분석 결과가 없어요. 분석 파일을 남기지 않은 학습이거나 파일을 읽지 못했어요.</p>
  return (
    <>
      <CurveCard points={value.train} valid={value.valid} />
      <AnalysisBlock analysis={value.analysis} />
    </>
  )
}
