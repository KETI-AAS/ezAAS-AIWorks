import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CatalogPairDetailView } from "@/components/pairs/catalog-pair-detail"
import { PairDetail } from "@/components/pairs/pair-detail"
import { DetailFrame } from "@/components/registry/detail-frame"
import { CatalogDetailNotice, RealRowNote } from "@/components/registry/catalog-detail-notice"
import { datasetFromPairLine, toAasEnvironment, toAssetPair, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { catalogPairId } from "@/lib/registry/catalog-ids"
import { getCatalogPair } from "@/lib/registry/catalog"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { assetPairs, getAssetPair } from "@/lib/registry-data"

// 진짜 줄은 요청 때 DB 에서 읽는다.
export const dynamic = "force-dynamic"

export function generateStaticParams() {
  return assetPairs.map((p) => ({ id: p.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const pairId = catalogPairId(id)
  if (pairId !== null) {
    const r = await getCatalogPair(pairId)
    return r.kind === "ok"
      ? { title: `${datasetNameText(r.data.dataset_name)} → ${r.data.model_name} · AI Asset Pair` }
      : { title: "AI Asset Pair" }
  }
  const pair = getAssetPair(id)
  if (!pair) return { title: "Asset Pair Not Found" }
  return {
    title: `${pair.title} · AI Asset Pair`,
    description: pair.description,
  }
}

// 진짜 줄(`regp-<짝 번호>`): 짝 · 모델 · 데이터셋 · AAS 를 등록 서비스 읽기 길에서 읽는다.
async function RegisteredPairPage({ pairId }: { pairId: number }) {
  const r = await getCatalogPair(pairId)
  if (r.kind === "not_found") notFound()
  if (r.kind !== "ok") return <CatalogDetailNotice what="짝" listHref="/pairs" code={r.kind === "error" ? r.code : undefined} />
  const d = r.data
  if (!d.model) return <CatalogDetailNotice what="짝의 모델" listHref="/pairs" code="catalog.model_missing" />
  const dataset = d.dataset ? toDataset(d.dataset) : toDataset(datasetFromPairLine(d))
  const pair = toAssetPair(d, toModel(d.model), dataset, d.model.serving?.readiness_state ?? null)
  const env = toAasEnvironment(d.environment)
  return (
    <DetailFrame kind="짝" name={pair.title} listHref="/pairs" next={nextFor(pair.model.id)}>
      <RealRowNote>
        등록된 값입니다. 등록되지 않은 항목은 「—」으로 표시합니다.
        {d.dataset === null ? " 이 짝의 데이터셋 정보를 불러오지 못해 이름만 보입니다." : ""}
      </RealRowNote>
      <CatalogPairDetailView view={{ pair, detail: d, aas: env ? { env, versionLabel: d.aas_version_label } : null }} />
    </DetailFrame>
  )
}

// 「다음 할 일」: 짝의 모델로 추론해보기(판정은 짝 상세의 「추론 가능」 표시와 같은 읽기) · 이 모델로 학습
function nextFor(modelId: string) {
  return {
    title: "이 짝의 모델로 추론해 보거나 이어서 학습해 보세요",
    description: "짝은 데이터셋 하나와 모델 하나를 묶은 것입니다. 추론은 그 모델로, 학습은 내 데이터로 이어서 합니다.",
    modelId,
    trainModelId: modelId,
    trainLabel: "이 모델로 학습",
  }
}

export default async function PairPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const pairId = catalogPairId(id)
  if (pairId !== null) return RegisteredPairPage({ pairId })
  const pair = getAssetPair(id)
  if (!pair) notFound()
  return (
    <DetailFrame kind="짝" name={pair.title} listHref="/pairs" next={nextFor(pair.model.id)}>
      <PairDetail pair={pair} />
    </DetailFrame>
  )
}
