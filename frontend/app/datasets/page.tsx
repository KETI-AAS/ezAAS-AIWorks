import type { Metadata } from "next"

import { CatalogExplore } from "@/components/works/catalog-explore"

// 실제 연결 모드에서는 등록된 데이터셋을 요청마다 DB(RegistryEngine)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI 데이터셋",
  description: "등록된 AI 데이터셋 목록을 탐색하세요.",
}

export default async function DatasetsPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams
  return <CatalogExplore mode="datasets" task={task} />
}
