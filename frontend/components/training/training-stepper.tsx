"use client"

import { Stepper, type StepState } from "@/components/stepper"
import { Card, CardContent } from "@/components/ui/card"

export const TRAINING_STEPS = [
  "모델 선택",
  "데이터 업로드",
  "열 맞추기",
  "데이터 검증",
  "자동 전처리",
  "학습",
  "결과 확인",
] as const

export function TrainingStepper({
  currentStep,
  onStepClick,
  // 아직 연결되지 않은 단계 번호. 지나가도 ✓(끝남)를 찍지 않고 「연결 전」으로 보인다. 안 넘기면 그대로.
  pending = [],
}: {
  currentStep: number
  onStepClick: (step: number) => void
  pending?: readonly number[]
}) {
  const stateOf = (n: number): StepState =>
    n === currentStep ? "current" : pending.includes(n) ? "pending" : n < currentStep ? "done" : "todo"
  return (
    <Card size="sm">
      <CardContent className="py-1">
        <Stepper
          ariaLabel="학습 단계"
          steps={TRAINING_STEPS.map((label, i) => ({ label, state: stateOf(i + 1) }))}
          onStepClick={onStepClick}
        />
      </CardContent>
    </Card>
  )
}
