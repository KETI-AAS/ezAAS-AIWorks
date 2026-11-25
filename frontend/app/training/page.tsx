import type { Metadata } from "next"

import { MockBanner, TRAINING_INTRO_TEXT } from "@/components/mock-banner"
import { TrainingLanding } from "@/components/training/training-landing"

export const metadata: Metadata = {
  title: "내 데이터로 학습 — AAS AIWorks",
  description:
    "내 데이터를 등록된 모델에 연결해 학습합니다.",
}

export default function TrainingPage() {
  return (
    <>
      <MockBanner>{TRAINING_INTRO_TEXT}</MockBanner>
      <TrainingLanding />
    </>
  )
}
