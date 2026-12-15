import type { Metadata } from "next"

import { PairsExplorer } from "@/components/pairs/pairs-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogPairs } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 쌍을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI 자산 쌍",
  description:
    "데이터셋 하나와 모델 하나를 AAS 정보로 묶은 쌍을 찾아봅니다.",
}

export default async function PairsPage() {
  if (!isRegistryEngineLive()) return <PairsExplorer />
  const r = await loadCatalogPairs()
  return <PairsExplorer pairs={r.ok ? r.data.pairs : []} catalogError={r.ok ? undefined : r.message} />
}
