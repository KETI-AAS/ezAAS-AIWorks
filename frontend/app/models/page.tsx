import type { Metadata } from "next"

import { MockBanner, MODEL_SAMPLE_TEXT } from "@/components/mock-banner"
import { BrowseTabs } from "@/components/registry/browse-tabs"
import { ModelExplorer } from "@/components/registry/model-explorer"
import { CatalogNotice, RegisteredModels, SampleHeading } from "@/components/registry/registered-models"
import { listCatalogModels } from "@/lib/registry/catalog"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"

// 올린 모델은 요청마다 DB 에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "모델 — AAS AIWorks",
  description: "등록된 모델 목록을 찾아보세요.",
}

export default async function ModelsPage() {
  const catalog = await listCatalogModels()
  return (
    <>
      <BrowseTabs active="models" />
      <RegisteredModels />
      <SampleHeading />
      {SHOW_SAMPLE_DATA && <MockBanner>{MODEL_SAMPLE_TEXT}</MockBanner>}
      {catalog.kind !== "ok" && <CatalogNotice what="모델" code={catalog.kind === "error" ? catalog.code : undefined} />}
      <ModelExplorer catalog={catalog.kind === "ok" ? catalog.data : []} />
    </>
  )
}
