import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getDataset, datasets } from "@/lib/registry-data"
import { DatasetDetail } from "@/components/dataset/dataset-detail"
import { CatalogDetailNotice, RealRowNote } from "@/components/registry/catalog-detail-notice"
import { aasEnvironmentFor, toAasEnvironment, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { catalogDatasetId } from "@/lib/registry/catalog-ids"
import { getCatalogDataset, listCatalogModels } from "@/lib/registry/catalog"

// 진짜 줄은 요청 때 DB 에서 읽는다.
export const dynamic = "force-dynamic"

export function generateStaticParams() {
  return datasets.map((d) => ({ id: d.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const datasetId = catalogDatasetId(id)
  if (datasetId !== null) {
    const r = await getCatalogDataset(datasetId)
    return r.kind === "ok" ? { title: `${r.data.name} · 데이터셋`, description: r.data.description ?? undefined } : { title: "데이터셋" }
  }
  const dataset = getDataset(id)
  if (!dataset) return { title: "데이터셋을 찾을 수 없습니다" }
  return {
    title: `${dataset.name} · 데이터셋`,
    description: dataset.description,
  }
}

// 진짜 줄(`regd-<번호>`): 데이터셋 · 판 · 이어진 모델 · AAS 를 등록 서비스 읽기 길에서 읽는다.
async function RegisteredDatasetPage({ datasetId }: { datasetId: number }) {
  const r = await getCatalogDataset(datasetId)
  if (r.kind === "not_found") notFound()
  if (r.kind !== "ok") return <CatalogDetailNotice what="데이터셋" listHref="/datasets" code={r.kind === "error" ? r.code : undefined} />
  const d = r.data
  const all = await listCatalogModels()
  const modelIds = new Set(d.pairs.map((p) => p.ai_model_id))
  const linked = all.kind === "ok" ? all.data.filter((m) => modelIds.has(m.ai_model_id)).map(toModel) : []
  const env = aasEnvironmentFor("dataset", toAasEnvironment(d.environment))
  const dataset = toDataset(d)
  return (
    <>
      <RealRowNote>
        등록된 값입니다. 값이 없는 항목은 보이지 않습니다.
        {all.kind !== "ok" ? " 이 데이터셋을 사용하는 모델 목록을 불러오지 못했습니다." : ""}
      </RealRowNote>
      <DatasetDetail
        dataset={dataset}
        visibility={d.visibility}
        record={d}
        linkedModels={linked}
        aas={env ? { env, versionLabel: d.pairs.find((p) => p.aas_version_label)?.aas_version_label ?? null, createdAt: d.pairs.find((p) => p.aas_identifier)?.created_at } : null}
      />
    </>
  )
}

export default async function DatasetPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const datasetId = catalogDatasetId(id)
  if (datasetId !== null) return RegisteredDatasetPage({ datasetId })
  const dataset = getDataset(id)
  if (!dataset) notFound()
  return <DatasetDetail dataset={dataset} />
}
