import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { DatasetDetail } from "@/components/registry-engine/dataset/dataset-detail"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogDataset } from "@/lib/api/registry-engine-catalog"
import { getCatalogDataset } from "@/lib/registry/catalog"
import { catalogDatasetId } from "@/lib/registry/catalog-ids"
import { datasetNameText } from "@/lib/registry/dataset-name"

// 등록된 데이터셋(번호 regd-<데이터셋 번호>)은 요청 때 DB(RegistryEngine)에서 읽는다.
export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  if (!isRegistryEngineLive()) return { title: "백엔드 연결 필요" }
  const { id } = await params
  const datasetId = catalogDatasetId(id)
  if (datasetId !== null) {
    const r = await getCatalogDataset(datasetId)
    return r.kind === "ok" ? { title: `${datasetNameText(r.data.name)} · 데이터셋` } : { title: "데이터셋" }
  }
  return { title: "자산을 찾을 수 없습니다" }
}

export default async function DatasetPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const datasetId = catalogDatasetId(id)
  if (datasetId !== null) {
    const r = await loadCatalogDataset(datasetId)
    if (r.kind === "not_found") notFound()
    if (r.kind === "error") return <CatalogLoadError title="데이터셋 정보를 불러오지 못했습니다" message={r.message} />
    return <DatasetDetail dataset={r.data.dataset} linkedModels={r.data.linkedModels} aasEnv={r.data.aasEnv} versionIds={r.data.versionIds} />
  }
  // 라이브(DB 연결)에서는 예시 데이터셋을 보이지 않는다.
  notFound()
}
