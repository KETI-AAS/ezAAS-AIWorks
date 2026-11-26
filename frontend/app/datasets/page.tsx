import type { Metadata } from "next"

import { DATASET_SAMPLE_TEXT, MockBanner } from "@/components/mock-banner"
import { BrowseTabs } from "@/components/registry/browse-tabs"
import { DatasetExplorer } from "@/components/registry/dataset-explorer"
import { CatalogNotice, RegisteredDatasets, SampleHeading } from "@/components/registry/registered-models"
import { listCatalogDatasets } from "@/lib/registry/catalog"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "데이터셋 — AAS AIWorks",
  description: "등록된 데이터셋 목록을 찾아보세요.",
}

export default async function DatasetsPage() {
  const catalog = await listCatalogDatasets()
  return (
    <>
      <BrowseTabs active="datasets" />
      <RegisteredDatasets />
      <SampleHeading />
      {SHOW_SAMPLE_DATA && <MockBanner>{DATASET_SAMPLE_TEXT}</MockBanner>}
      {catalog.kind !== "ok" && <CatalogNotice what="데이터셋" code={catalog.kind === "error" ? catalog.code : undefined} />}
      <DatasetExplorer catalog={catalog.kind === "ok" ? catalog.data : []} />
    </>
  )
}
