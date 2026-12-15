import type { Metadata } from "next"
import Link from "next/link"
import { List } from "lucide-react"

import { AasGraphView } from "@/components/aas-catalog/graph-view"
import { SourceAlerts } from "@/components/aas-catalog/parts"
import { PageContainer, PageHeader } from "@/components/layout/page"
import { Button } from "@/components/ui/button"
import { loadAasCatalog } from "@/lib/aas-catalog/load"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AAS 관계 보기",
  description: "모델 AAS 를 가운데 두고 데이터 · 학습 조합 · 모델 버전이 어떻게 이어지는지 그림으로 봅니다.",
}

export default async function AasGraphPage({ searchParams }: { searchParams: Promise<{ hub?: string | string[] }> }) {
  const sp = await searchParams
  const hub = Array.isArray(sp.hub) ? sp.hub[0] : sp.hub
  const catalog = await loadAasCatalog({ withConcepts: true })
  return (
    <>
      <PageHeader
        eyebrow="AAS GRAPH"
        title="AAS 관계 보기"
        description="모델 AAS 를 가운데 두고, 그 모델을 위해 만든 데이터와 그 모델로 한 학습이 어떻게 이어지는지 봅니다."
        breadcrumb={[{ label: "홈", href: "/" }, { label: "AAS 카탈로그", href: "/aas" }, { label: "관계 보기" }]}
        width="wide"
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href="/aas" />}>
            <List data-icon="inline-start" />
            목록으로 보기
          </Button>
        }
      />
      <PageContainer width="wide">
        <SourceAlerts sources={catalog.sources} />
        <AasGraphView catalog={catalog} initialHub={hub ?? null} />
      </PageContainer>
    </>
  )
}
