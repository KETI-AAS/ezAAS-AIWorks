"use client"

import { Badge } from "@/components/ui/badge"
import type { TrainRunReport } from "@/lib/de/client"
import { verdictView, type VerdictKind } from "@/lib/training/report-view"

// 판정 배지. 7단계 결과 · 다시 보기 화면(train-result-panel)이 함께 쓴다.
const KIND_CLASS: Record<VerdictKind, string> = {
  passed: "border-emerald-600 bg-emerald-100 text-emerald-900",
  below_threshold: "border-red-600 bg-red-100 text-red-900",
  not_set: "border-slate-400 bg-slate-100 text-slate-800",
  no_result: "border-dashed border-border bg-transparent text-muted-foreground",
  unknown: "border-amber-600 bg-amber-100 text-amber-900",
}

export function Verdict({ report }: { report: TrainRunReport }) {
  const v = verdictView(report)
  return (
    <div>
      <Badge
        variant="outline"
        className={`h-auto whitespace-normal py-1 text-sm ${KIND_CLASS[v.kind]}`}
        data-testid="train-verdict"
        data-kind={v.kind}
      >
        {v.text}
      </Badge>
    </div>
  )
}
