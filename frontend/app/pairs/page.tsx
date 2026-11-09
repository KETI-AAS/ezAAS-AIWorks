import type { Metadata } from "next"

import { MockBanner } from "@/components/mock-banner"
import { PairsExplorer } from "@/components/pairs/pairs-explorer"
import { RegisteredPairs, SampleHeading } from "@/components/registry/registered-models"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Asset Pairs — AI Model Registry",
  description:
    "AAS 메타데이터로 연결된 데이터셋–모델 페어를 탐색하세요. 하나의 데이터셋과 하나의 모델이 1:1로 연계됩니다.",
}

export default function PairsPage() {
  return (
    <>
      <RegisteredPairs />
      <SampleHeading />
      <MockBanner>페어의 이름 · 성능 · 검증 표시는 샘플 값이고 실제와 다를 수 있습니다.</MockBanner>
      <PairsExplorer />
    </>
  )
}
