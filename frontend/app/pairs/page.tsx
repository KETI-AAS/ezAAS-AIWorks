import type { Metadata } from "next"

import { PairsExplorer } from "@/components/registry-engine/pairs/pairs-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogPairs } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 쌍을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI 학습 조합",
  description:
    "어떤 데이터셋으로 어떤 모델을 학습했는지 한 묶음으로 찾아봅니다.",
}

export default async function PairsPage() {
  if (!isRegistryEngineLive()) return <PairsExplorer />
  const r = await loadCatalogPairs()
  return <PairsExplorer pairs={r.ok ? r.data.pairs : []} catalogError={r.ok ? undefined : r.message} />
}
