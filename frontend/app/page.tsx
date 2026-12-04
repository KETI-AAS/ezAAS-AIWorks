import { HomeExplorer } from "@/components/home/home-explorer"
import { CatalogNotice } from "@/components/registry/registered-models"
import { getCatalogCounts, listCatalogDatasets, listCatalogModels } from "@/lib/registry/catalog"
import { readHomeQuery } from "@/lib/registry/home-search"

// 등록한 모델 · 데이터셋은 요청마다 DB 에서 읽는다. 주소에 q 가 있으면 서비스가 이름 · 태그로 찾은 줄만 받는다.
export const dynamic = "force-dynamic"

export default async function HomePage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const query = readHomeQuery((await searchParams).q)
  const [models, datasets, counts] = await Promise.all([listCatalogModels(query), listCatalogDatasets(query), getCatalogCounts()])
  // 못 읽은 것은 알림 하나로 말한다 — 「없다」 로 보이지 않게 그 칸은 그리지 않는다.
  const failed = models.kind !== "ok" ? { what: "모델", result: models }
    : datasets.kind !== "ok" ? { what: "데이터셋", result: datasets }
    : counts.kind !== "ok" ? { what: "등록 현황", result: counts }
    : null
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8 md:py-10">
      {failed && <CatalogNotice what={failed.what} code={failed.result.kind === "error" ? failed.result.code : undefined} />}
      <HomeExplorer
        query={query}
        counts={counts.kind === "ok" ? counts.data : undefined}
        registered={models.kind === "ok" ? models.data : undefined}
        datasets={datasets.kind === "ok" ? datasets.data : undefined}
        unreadModels={models.kind !== "ok"}
        unreadDatasets={datasets.kind !== "ok"}
      />
    </div>
  )
}
