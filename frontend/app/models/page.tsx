import type { Metadata } from "next"

import { MockBanner, MODEL_SAMPLE_TEXT } from "@/components/mock-banner"
import { ModelExplorer } from "@/components/registry/model-explorer"
import { RegisteredModels, SampleHeading } from "@/components/registry/registered-models"

// 올린 모델은 요청마다 DB 에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Model — AI Model Registry",
  description: "등록된 AI 모델 목록을 탐색하세요.",
}

export default function ModelsPage() {
  return (
    <>
      <RegisteredModels />
      <SampleHeading />
      <MockBanner>{MODEL_SAMPLE_TEXT}</MockBanner>
      <ModelExplorer />
    </>
  )
}
