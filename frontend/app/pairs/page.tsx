import type { Metadata } from "next"

import { PairsExplorer } from "@/components/pairs/pairs-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogPairs } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 쌍을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI Asset Pairs — AI Model Registry",
  description:
    "AAS 메타데이터로 연결된 데이터셋–모델 페어를 탐색하세요. 하나의 데이터셋과 하나의 모델이 1:1로 연계됩니다.",
}

export default async function PairsPage() {
  if (!isRegistryEngineLive()) return <PairsExplorer />
  const r = await loadCatalogPairs()
  return <PairsExplorer pairs={r.ok ? r.data.pairs : []} catalogError={r.ok ? undefined : r.message} />
}
