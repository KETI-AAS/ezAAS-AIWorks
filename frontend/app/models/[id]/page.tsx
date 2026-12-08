import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getModel, models } from "@/lib/registry-data"
import { ModelDetail } from "@/components/model/model-detail"
import { CatalogLoadError } from "@/components/registry/catalog-load-error"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogModel } from "@/lib/api/capability-discovery-catalog"
import { getCatalogModel } from "@/lib/registry/catalog"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"

// 등록된 모델(번호 reg-<모델 버전 번호>)은 요청 때 DB(capability-discovery)에서 읽는다.
export const dynamic = "force-dynamic"

export function generateStaticParams() {
  return models.map((m) => ({ id: m.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const versionId = catalogModelVersion(id)
  if (versionId !== null) {
    const r = await getCatalogModel(versionId)
    return r.kind === "ok" ? { title: `${r.data.name} · Model` } : { title: "Model" }
  }
  const model = getModel(id)
  if (!model) return { title: "Model Not Found" }
  return {
    title: `${model.name} · Model`,
    description: model.description,
  }
}

export default async function ModelPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const versionId = catalogModelVersion(id)
  if (versionId !== null) {
    const r = await loadCatalogModel(versionId)
    if (r.kind === "not_found") notFound()
    if (r.kind === "error") return <CatalogLoadError title="모델 정보를 불러오지 못했습니다" message={r.message} />
    return <ModelDetail model={r.data.model} dataset={r.data.dataset} aasEnv={r.data.aasEnv} live={r.data} />
  }
  // 라이브(DB 연결)에서는 예시 모델을 보이지 않는다.
  if (isRegistryEngineLive()) notFound()
  const model = getModel(id)
  if (!model) notFound()
  return <ModelDetail model={model} />
}
