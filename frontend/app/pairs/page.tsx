import type { Metadata } from "next"

import { CatalogExplore } from "@/components/works/catalog-explore"

// 실제 연결 모드에서는 등록된 쌍을 요청마다 DB(RegistryEngine)에서 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AI 학습 조합",
  description:
    "어떤 데이터셋으로 어떤 모델을 학습했는지 한 묶음으로 찾아봅니다.",
}

export default async function PairsPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams
  return <CatalogExplore mode="pairs" task={task} />
}
