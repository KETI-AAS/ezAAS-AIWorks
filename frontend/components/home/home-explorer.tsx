"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { HomeFilters } from "@/components/home/home-filters"
import { HomeNoModels, HomeNothingFound, HomeSearchResults } from "@/components/home/home-results"
import { HomeSearchBox } from "@/components/home/home-search-box"
import { HomeStats } from "@/components/home/home-stats"
import { RecentModels } from "@/components/home/recent-models"
import { CATALOG_LIST_LIMIT } from "@/lib/registry/catalog-limits"
import { toDataset } from "@/lib/registry/catalog-adapter"
import type { CatalogCounts, CatalogDataset, CatalogModel } from "@/lib/registry/catalog-types"
import { homeModelLines, recentRegisteredModels } from "@/lib/registry/home-models"
import { homeFacetValues, matchesSelected, readHomeQuery } from "@/lib/registry/home-search"
import { pairFilterGroups, presentFilterGroups } from "@/lib/registry-facets"

// 홈 — 9월 판(982659c)의 자리 그대로: 머리 글 · 찾기 칸 · 숫자 타일 · 필터 줄 · 결과. 값은 모두 등록 DB 의 실제 값이다.
// 찾기는 서버가 한다(주소의 q). 필터는 받은 줄을 좁힌다. 예시 숫자 · 추천 학습 조합은 두지 않는다.
// registered · datasets: 읽기 길의 진짜 줄(q 가 있으면 서비스가 찾은 줄). unread*: 못 읽었을 때 — 「없다」 · 「0개」 로 말하지 않는다.
export function HomeExplorer({
  query = "",
  counts,
  registered = [],
  datasets = [],
  unreadModels = false,
  unreadDatasets = false,
}: {
  query?: string
  counts?: CatalogCounts
  registered?: CatalogModel[]
  datasets?: CatalogDataset[]
  unreadModels?: boolean
  unreadDatasets?: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [draft, setDraft] = useState(query)
  const [shownQuery, setShownQuery] = useState(query)
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  // 뒤로 가기처럼 주소의 q 가 바뀌면 칸의 글도 따라간다.
  if (query !== shownQuery) {
    setShownQuery(query)
    setDraft(query)
  }

  const modelLines = useMemo(() => homeModelLines(registered), [registered])
  const datasetLines = useMemo(() => datasets.map((d) => ({ dataset: toDataset(d), usedByCount: d.pair_count })), [datasets])
  const recent = useMemo(() => recentRegisteredModels(registered), [registered])
  const groups = useMemo(
    () => presentFilterGroups(pairFilterGroups, [...modelLines.map((l) => homeFacetValues(l.model)), ...datasetLines.map((l) => homeFacetValues(l.dataset))]),
    [modelLines, datasetLines],
  )

  const filtering = Object.values(selected).some((values) => values.length > 0)
  const searching = query !== "" || filtering
  const foundModels = modelLines.filter((l) => matchesSelected(homeFacetValues(l.model), selected))
  const foundDatasets = datasetLines.filter((l) => matchesSelected(homeFacetValues(l.dataset), selected))
  const capped = registered.length >= CATALOG_LIST_LIMIT || datasets.length >= CATALOG_LIST_LIMIT
  const countText = (unread: boolean, n: number) => (unread ? "—" : `${n}개`)
  const summary = searching
    ? `모델 ${countText(unreadModels, foundModels.length)} · 데이터셋 ${countText(unreadDatasets, foundDatasets.length)} 검색됨${capped ? ` (한 번에 ${CATALOG_LIST_LIMIT}개까지만 봅니다)` : ""}`
    : null

  const go = (text: string) => {
    const q = readHomeQuery(text)
    startTransition(() => router.push(q ? `/?q=${encodeURIComponent(q)}` : "/", { scroll: false }))
  }

  const toggle = (groupId: string, option: string) =>
    setSelected((prev) => {
      const current = prev[groupId] ?? []
      return { ...prev, [groupId]: current.includes(option) ? current.filter((o) => o !== option) : [...current, option] }
    })

  const reset = () => {
    setSelected({})
    setDraft("")
    if (query) go("")
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <section className="flex flex-col items-center gap-6 pt-6 text-center md:pt-10">
        <div className="flex flex-col gap-4">
          <h1 className="mx-auto max-w-3xl text-3xl font-semibold tracking-tight text-balance md:text-5xl">
            AAS AIWorks{" "}
            <span className="text-primary">
              제조 AI 자산 관리
            </span>
          </h1>

          <p className="mx-auto max-w-3xl text-base leading-relaxed text-muted-foreground md:text-lg">
            표준화된 메타데이터를 활용하여 AI 모델과 데이터셋을
            연결하고,
            <br className="hidden md:block" />
            <span className="md:hidden"> </span>
            모델과 데이터 간의 관계와 이력을 탐색함으로써 제조 AI
            자산의 재사용과 확산을 지원합니다.
          </p>
        </div>

        <HomeSearchBox
          value={draft}
          pending={pending}
          onChange={setDraft}
          onSubmit={() => {
            go(draft)
            document.getElementById("results")?.scrollIntoView({ behavior: "smooth" })
          }}
        />

        {counts && <HomeStats counts={counts} />}
      </section>

      {/* 「찾아보기」 가 내려가는 자리는 9월 판처럼 필터 줄 머리다 */}
      <div className="flex flex-col gap-8" id="results">
        {(groups.length > 0 || searching) && (
          <HomeFilters groups={groups} selected={selected} summary={summary} onToggle={toggle} onReset={reset} />
        )}

        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{searching ? "검색 결과" : "최근 등록한 모델"}</h2>
          {searching && foundModels.length + foundDatasets.length > 0 ? (
            <HomeSearchResults models={foundModels} datasets={foundDatasets} />
          ) : unreadModels || (searching && unreadDatasets) ? (
            <p className="text-sm text-muted-foreground" data-testid="home-unread">목록을 불러오지 못했습니다.</p>
          ) : searching ? (
            <HomeNothingFound />
          ) : recent.length > 0 ? (
            <RecentModels lines={recent} />
          ) : (
            <HomeNoModels />
          )}
        </section>
      </div>
    </div>
  )
}
