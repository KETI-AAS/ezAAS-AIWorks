import { HomeExplorer } from "@/components/home/home-explorer"
import { CatalogNotice } from "@/components/registry/registered-models"
import { listCatalogModels } from "@/lib/registry/catalog"

// 등록한 모델은 요청마다 DB 에서 읽는다(최신순 앞 여섯은 홈이 고른다).
export const dynamic = "force-dynamic"

export default async function HomePage() {
  const catalog = await listCatalogModels()
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
      {catalog.kind !== "ok" && <CatalogNotice what="모델" code={catalog.kind === "error" ? catalog.code : undefined} />}
      <HomeExplorer registered={catalog.kind === "ok" ? catalog.data : []} />
    </div>
  )
}
