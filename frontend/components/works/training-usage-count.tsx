"use client"

import { Repeat2 } from "lucide-react"

import { useTrainingUseCount } from "@/lib/works/training-usage"

export function TrainingUsageCount({ modelId, prominent = false }: { modelId: string; prominent?: boolean }) {
  const count = useTrainingUseCount(modelId)

  return (
    <span
      title="이 브라우저에서 데모 추가 학습을 완료한 횟수"
      aria-label={`Training 사용 ${count}회. 이 브라우저에서 데모 추가 학습을 완료한 횟수`}
      className={prominent ? "inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary" : "inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground"}
    >
      <Repeat2 aria-hidden className="size-4" />
      Training 사용 {count.toLocaleString()}회
    </span>
  )
}
