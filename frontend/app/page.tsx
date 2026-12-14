import { HomeExplorer } from "@/components/home/home-explorer"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogPairs } from "@/lib/api/capability-discovery-catalog"

// 실제 연결 모드에서는 등록된 쌍을 요청마다 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export default async function HomePage() {
  if (!isRegistryEngineLive()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
        <HomeExplorer />
      </div>
    )
  }
  const r = await loadCatalogPairs()
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
      <HomeExplorer
        catalog={r.ok ? r.data : { pairs: [], modelCount: 0, datasetCount: 0 }}
        catalogError={r.ok ? undefined : r.message}
      />
    </div>
  )
}
