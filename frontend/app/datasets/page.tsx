import type { Metadata } from "next"

import { DatasetExplorer } from "@/components/registry/dataset-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogDatasets } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 데이터셋을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Dataset — AI Model Registry",
  description: "등록된 AI 데이터셋 목록을 탐색하세요.",
}

export default async function DatasetsPage() {
  if (!isRegistryEngineLive()) return <DatasetExplorer />
  const r = await loadCatalogDatasets()
  return r.ok ? (
    <DatasetExplorer items={r.data.datasets} usedBy={r.data.usedBy} />
  ) : (
    <DatasetExplorer items={[]} catalogError={r.message} />
  )
}
