import type { Metadata } from "next"

import { CatalogExplore } from "@/components/works/catalog-explore"

// 실제 연결 모드에서는 등록된 모델을 요청마다 DB(RegistryEngine)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI 모델",
  description: "등록된 AI 모델 목록을 탐색하세요.",
}

export default async function ModelsPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams
  return <CatalogExplore mode="models" task={task} />
}
