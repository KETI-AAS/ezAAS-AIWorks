import type { Metadata } from "next"

import { TrainingLanding } from "@/components/deploy-engine/training/training-landing"

export const metadata: Metadata = {
  title: "AI 학습",
  description:
    "제조 현장의 레거시 데이터를 AAS 기반 열 맞추기와 자동 전처리를 통해 AI 모델에 학습시키는 통합 워크플로입니다.",
}

// 「내 데이터로 학습」 첫 화면: 소개(랜딩). 「내 데이터로 학습시켜보기」 → /training/start(실제 학습 작업 화면)
export default function TrainingPage() {
  return <TrainingLanding />
}
