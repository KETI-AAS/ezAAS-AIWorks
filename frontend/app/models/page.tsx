import type { Metadata } from "next"

import { ModelExplorer } from "@/components/registry/model-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogModels } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 모델을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Model — AI Model Registry",
  description: "등록된 AI 모델 목록을 탐색하세요.",
}

export default async function ModelsPage() {
  if (!isRegistryEngineLive()) return <ModelExplorer />
  const r = await loadCatalogModels()
  return r.ok ? (
    <ModelExplorer items={r.data.models} datasetNames={r.data.datasetNames} />
  ) : (
    <ModelExplorer items={[]} catalogError={r.message} />
  )
}
