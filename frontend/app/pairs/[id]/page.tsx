import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CatalogPairDetailView } from "@/components/pairs/catalog-pair-detail"
import { PairDetail } from "@/components/pairs/pair-detail"
import { CatalogDetailNotice, RealRowNote } from "@/components/registry/catalog-detail-notice"
import { datasetFromPairLine, toAasEnvironment, toAssetPair, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { catalogPairId } from "@/lib/registry/catalog-ids"
import { getCatalogPair } from "@/lib/registry/catalog"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { assetPairs, getAssetPair } from "@/lib/registry-data"
import { engineIoOf, supportedFramework } from "@/lib/registry/detail-view"
import { representativeVersionId } from "@/lib/registry/model-links"
import { loadContract } from "@/lib/inference/contract-source"
import { deViewerId } from "@/lib/de/config"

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
      ? { title: `${datasetNameText(r.data.dataset_name)} → ${r.data.model_name} · AI 페어` }
      : { title: "AI 페어" }
  }
  const pair = getAssetPair(id)
  if (!pair) return { title: "AI 페어를 찾을 수 없습니다" }
  return {
    title: `${pair.title} · AI 페어`,
    description: pair.description,
  }
}

// 진짜 줄(`regp-<짝 번호>`): 짝 · 모델 · 데이터셋 · AAS 를 등록 서비스 읽기 길에서 읽는다.
async function RegisteredPairPage({ pairId }: { pairId: number }) {
  const r = await getCatalogPair(pairId)
  if (r.kind === "not_found") notFound()
  if (r.kind !== "ok") return <CatalogDetailNotice what="AI 페어" listHref="/pairs" code={r.kind === "error" ? r.code : undefined} />
  const d = r.data
  if (!d.model) return <CatalogDetailNotice what="AI 페어의 모델" listHref="/pairs" code="catalog.model_missing" />
  const dataset = d.dataset ? toDataset(d.dataset) : toDataset(datasetFromPairLine(d))
  const pair = toAssetPair(d, toModel(d.model), dataset, d.model.serving?.readiness_state ?? null)
  const env = toAasEnvironment(d.environment)
  // 입력 칸은 명판이 아니라 모델의 대표 버전(추론 단추가 여는 버전)의 엔진 입력 계약에서 읽는다
  const io = engineIoOf(await loadContract(representativeVersionId(d.model)))
  const framework = supportedFramework(d.model.framework, d.model.overrides)
  return (
    <>
      <RealRowNote>
        등록된 값입니다. 등록되지 않은 항목은 「—」으로 표시합니다.
        {d.dataset === null ? " 이 AI 페어의 데이터셋 정보를 불러오지 못해 이름만 보입니다." : ""}
      </RealRowNote>
      <CatalogPairDetailView view={{ pair, detail: d, aas: env ? { env, versionLabel: d.aas_version_label } : null, io, framework, viewerId: deViewerId() }} />
    </>
  )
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
  return <PairDetail pair={pair} />
}
