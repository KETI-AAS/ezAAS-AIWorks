import type { Metadata } from "next"

import { MockBanner, PAIR_SAMPLE_TEXT } from "@/components/mock-banner"
import { BrowseTabs } from "@/components/registry/browse-tabs"
import { PairsExplorer } from "@/components/pairs/pairs-explorer"
import { CatalogNotice, RegisteredPairs, SampleHeading } from "@/components/registry/registered-models"
import { listCatalogDatasets, listCatalogModels, listCatalogPairs } from "@/lib/registry/catalog"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Asset Pairs — AAS AIWorks",
  description:
    "AAS 메타데이터로 연결된 데이터셋–모델 페어를 탐색하세요. 하나의 데이터셋과 하나의 모델이 1:1로 연계됩니다.",
}

export default async function PairsPage() {
  const [pairs, models, datasets] = await Promise.all([listCatalogPairs(), listCatalogModels(), listCatalogDatasets()])
  const ok = pairs.kind === "ok" && models.kind === "ok" && datasets.kind === "ok"
  const failed = [pairs, models, datasets].find((r) => r.kind !== "ok")
  return (
    <>
      <BrowseTabs active="pairs" />
      <RegisteredPairs />
      <SampleHeading />
      {SHOW_SAMPLE_DATA && <MockBanner>{PAIR_SAMPLE_TEXT}</MockBanner>}
      {!ok && <CatalogNotice what="짝" code={failed?.kind === "error" ? failed.code : undefined} />}
      <PairsExplorer catalog={ok ? { pairs: pairs.data, models: models.data, datasets: datasets.data } : undefined} />
    </>
  )
}
