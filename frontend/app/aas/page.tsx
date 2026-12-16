import type { Metadata } from "next"

import { AasCatalogView } from "@/components/aas-catalog/catalog-view"
import { loadAasCatalog } from "@/lib/aas-catalog/load"

// RegistryEngine 목록과 DatasetEngine 카탈로그(ai-ready 버킷의 aas.json)를 요청마다 읽는다.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "AAS 카탈로그",
  description: "모델 AAS 를 기준으로 데이터셋 AAS · 학습 조합 · 모델 버전을 한곳에서 봅니다.",
}

export default async function AasCatalogPage() {
  const catalog = await loadAasCatalog()
  return <AasCatalogView catalog={catalog} />
}
