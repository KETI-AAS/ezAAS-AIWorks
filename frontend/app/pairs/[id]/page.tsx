import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { PairDetail, type PairDetailLive } from "@/components/registry-engine/pairs/pair-detail"
import { isRegistryEngineLive } from "@/lib/config"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import { datasetFromPairLine, toAssetPair, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { getCatalogPair } from "@/lib/registry/catalog"
import { catalogPairId } from "@/lib/registry/catalog-ids"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { assetPairs, getAssetPair, type AssetPair } from "@/lib/registry-data"

// 등록된 쌍(번호 regp-<쌍 번호>)은 요청 때 DB(capability-discovery)에서 읽는다.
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
      ? { title: `${datasetNameText(r.data.dataset_name)} → ${r.data.model_name} · AI 학습 조합` }
      : { title: "AI 학습 조합" }
  }
  const pair = getAssetPair(id)
  if (!pair) return { title: "학습 조합을 찾을 수 없습니다" }
  return {
    title: `${pair.title} · AI 학습 조합`,
    description: pair.description,
  }
}

/** 등록된 쌍: 쌍 · 모델 · 데이터셋을 DB 에서 읽어 공통 front 의 쌍 꼴(AssetPair)로 바꾼다. */
async function registeredPair(pairId: number): Promise<{ pair: AssetPair; live: PairDetailLive } | { error: string }> {
  const r = await getCatalogPair(pairId)
  if (r.kind === "not_found") notFound()
  if (r.kind === "unreachable") return { error: "capability-discovery 서비스에 연결하지 못했습니다." }
  if (r.kind === "error") return { error: r.message }
  const d = r.data
  if (!d.model) return { error: "이 학습 조합의 모델 정보를 읽지 못했습니다." }
  const dataset = d.dataset ? toDataset(d.dataset) : toDataset(datasetFromPairLine(d))
  const pair = toAssetPair(d, toModel(d.model), dataset, d.model.serving?.readiness_state ?? null)
  return {
    pair,
    live: {
      inference: await inferenceEntryFor(pair.model.id),
      modelVersionIds: d.model.versions.map((v) => v.ai_model_version_id),
      datasetVersionIds: d.dataset ? d.dataset.versions.map((v) => v.aid_version_id) : [],
    },
  }
}

export default async function PairPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const pairId = catalogPairId(id)
  if (pairId !== null) {
    const r = await registeredPair(pairId)
    if ("error" in r) return <CatalogLoadError title="학습 조합 정보를 불러오지 못했습니다" message={r.error} />
    return <PairDetail pair={r.pair} live={r.live} />
  }
  // 라이브(DB 연결)에서는 예시 쌍을 보이지 않는다.
  if (isRegistryEngineLive()) notFound()
  const pair = getAssetPair(id)
  if (!pair) notFound()
  return <PairDetail pair={pair} />
}
