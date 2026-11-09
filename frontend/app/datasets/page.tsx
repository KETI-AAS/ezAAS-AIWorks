import type { Metadata } from "next"

import { MockBanner } from "@/components/mock-banner"
import { DatasetExplorer } from "@/components/registry/dataset-explorer"
import { RegisteredDatasets, SampleHeading } from "@/components/registry/registered-models"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Dataset — AI Model Registry",
  description: "등록된 AI 데이터셋 목록을 탐색하세요.",
}

export default function DatasetsPage() {
  return (
    <>
      <RegisteredDatasets />
      <SampleHeading />
      <MockBanner>데이터셋의 설명 · 건수 · 분포는 샘플 값이고 실제와 다를 수 있습니다.</MockBanner>
      <DatasetExplorer />
    </>
  )
}
