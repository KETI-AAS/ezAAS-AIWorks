import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getModel, models } from "@/lib/registry-data"
import { ModelDetail } from "@/components/registry-engine/model/model-detail"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import { isRegistryEngineLive } from "@/lib/config"
import { loadCatalogModel } from "@/lib/api/capability-discovery-catalog"
import { SupersededNotice } from "@/components/registry-engine/registry/superseded-notice"
import { getCatalogModel, getSupersededBy } from "@/lib/registry/catalog"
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
    return r.kind === "ok" ? { title: `${r.data.name} · 모델` } : { title: "모델" }
  }
  const model = getModel(id)
  if (!model) return { title: "모델을 찾을 수 없습니다" }
  return {
    title: `${model.name} · 모델`,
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
    if (r.kind === "not_found") {
      // 대신된 판이면 404 대신 새 판으로 안내한다(0289). 지운 판 · 없는 번호 · 읽기 실패는 지금처럼 404.
      const s = await getSupersededBy(versionId)
      if (s.kind === "ok") return <SupersededNotice oldVersionId={versionId} newVersionId={s.data} />
      notFound()
    }
    if (r.kind === "error") return <CatalogLoadError title="모델 정보를 불러오지 못했습니다" message={r.message} />
    return <ModelDetail model={r.data.model} dataset={r.data.dataset} aasEnv={r.data.aasEnv} live={r.data} />
  }
  // 라이브(DB 연결)에서는 예시 모델을 보이지 않는다.
  if (isRegistryEngineLive()) notFound()
  const model = getModel(id)
  if (!model) notFound()
  return <ModelDetail model={model} />
}
