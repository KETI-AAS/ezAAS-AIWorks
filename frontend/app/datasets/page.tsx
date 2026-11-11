import type { Metadata } from "next"

import { DATASET_SAMPLE_TEXT, MockBanner } from "@/components/mock-banner"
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
      <MockBanner>{DATASET_SAMPLE_TEXT}</MockBanner>
      <DatasetExplorer />
    </>
  )
}
