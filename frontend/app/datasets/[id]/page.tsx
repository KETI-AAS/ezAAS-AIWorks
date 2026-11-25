import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getDataset, datasets } from "@/lib/registry-data"
import { DatasetDetail } from "@/components/dataset/dataset-detail"
import { DetailFrame } from "@/components/registry/detail-frame"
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
    return r.kind === "ok" ? { title: `${r.data.name} · Dataset`, description: r.data.description ?? undefined } : { title: "Dataset" }
  }
  const dataset = getDataset(id)
  if (!dataset) return { title: "Dataset Not Found" }
  return {
    title: `${dataset.name} · Dataset`,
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
    <DetailFrame kind="데이터셋" name={dataset.name} listHref="/datasets" next={nextFor(linked[0])}>
      <RealRowNote>
        등록 DB 의 값입니다. DB 에 없는 칸(분할 비율 · 클래스 분포 · 품질 · 검증 · 내려받기 수 등)은 「—」 · 「수치 없음」으로 비워 둡니다.
        {all.kind !== "ok" ? " 이어진 모델 목록은 등록 서비스에 닿지 못해 읽지 못했습니다." : ""}
      </RealRowNote>
      <DatasetDetail
        dataset={dataset}
        linkedModels={linked}
        aas={env ? { env, versionLabel: d.pairs.find((p) => p.aas_version_label)?.aas_version_label ?? null } : null}
      />
    </DetailFrame>
  )
}

// 「다음 할 일」: 이 데이터로 학습 · 이어진 모델이 있으면 그 모델로 추론해보기(판정은 모델 목록과 같은 읽기)
function nextFor(linkedModel?: { id: string; name: string }) {
  return {
    title: "이 데이터로 학습해 보세요",
    description: linkedModel
      ? `이 데이터셋으로 학습된 모델 「${linkedModel.name}」 로 추론해볼 수도 있습니다.`
      : "학습 일곱 단계는 AI 모델을 고르는 것부터 시작합니다.",
    modelId: linkedModel?.id,
    trainLabel: "이 데이터로 학습",
  }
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
  return (
    <DetailFrame kind="데이터셋" name={dataset.name} listHref="/datasets" next={nextFor()}>
      <DatasetDetail dataset={dataset} />
    </DetailFrame>
  )
}
