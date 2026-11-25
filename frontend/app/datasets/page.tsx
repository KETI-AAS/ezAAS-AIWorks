import type { Metadata } from "next"

import { DATASET_SAMPLE_TEXT, MockBanner } from "@/components/mock-banner"
import { BrowseTabs } from "@/components/registry/browse-tabs"
import { DatasetExplorer } from "@/components/registry/dataset-explorer"
import { CatalogNotice, RegisteredDatasets, SampleHeading } from "@/components/registry/registered-models"
import { listCatalogDatasets } from "@/lib/registry/catalog"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Dataset — AI Model Registry",
  description: "등록된 AI 데이터셋 목록을 탐색하세요.",
}

export default async function DatasetsPage() {
  const catalog = await listCatalogDatasets()
  return (
    <>
      <BrowseTabs active="datasets" />
      <RegisteredDatasets />
      <SampleHeading />
      <MockBanner>{DATASET_SAMPLE_TEXT}</MockBanner>
      {catalog.kind !== "ok" && <CatalogNotice what="데이터셋" code={catalog.kind === "error" ? catalog.code : undefined} />}
      <DatasetExplorer catalog={catalog.kind === "ok" ? catalog.data : []} />
    </>
  )
}
