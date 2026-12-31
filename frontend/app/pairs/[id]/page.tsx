import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { PairDetailView } from "@/components/works/pair-detail"

import type { InferenceEntry } from "@/lib/inference/readiness-reason"
import { isRegistryEngineLive } from "@/lib/config"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import { datasetFromPairLine, pairAccess, toAssetPair, toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { getCatalogPair } from "@/lib/registry/catalog"
import { catalogPairId } from "@/lib/registry/catalog-ids"
import { datasetNameText } from "@/lib/registry/dataset-name"
import type { AssetPair } from "@/lib/registry-data"

// 등록된 쌍(번호 regp-<쌍 번호>)은 요청 때 DB(RegistryEngine)에서 읽는다.
export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  if (!isRegistryEngineLive()) return { title: "백엔드 연결 필요" }
  const { id } = await params
  const pairId = catalogPairId(id)
  if (pairId !== null) {
    const r = await getCatalogPair(pairId)
    return r.kind === "ok"
      ? { title: `${datasetNameText(r.data.dataset_name)} → ${r.data.model_name} · AI 학습 조합` }
      : { title: "AI 학습 조합" }
  }
  return { title: "자산을 찾을 수 없습니다" }
}

/** 등록된 쌍: 쌍 · 모델 · 데이터셋을 DB 에서 읽어 공통 front 의 쌍 꼴(AssetPair)로 바꾼다. */
async function registeredPair(pairId: number): Promise<{
  pair: AssetPair; inference: InferenceEntry; environment?: string | null; purpose?: string | null
} | { error: string }> {
  const r = await getCatalogPair(pairId)
  if (r.kind === "not_found") notFound()
  if (r.kind === "unreachable") return { error: "RegistryEngine 서비스에 연결하지 못했습니다." }
  if (r.kind === "error") return { error: r.message }
  const d = r.data
  if (!d.model) return { error: "이 학습 조합의 모델 정보를 읽지 못했습니다." }
  const dataset = d.dataset ? toDataset(d.dataset) : toDataset(datasetFromPairLine(d))
  const pair = toAssetPair(d, toModel(d.model), dataset, d.model.serving?.readiness_state ?? null, pairAccess(d.model.license, d.dataset?.license ?? null))
  return {
    pair,
    inference: await inferenceEntryFor(pair.model.id),
    environment: d.application_environment,
    purpose: d.usage_purpose,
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
    return <PairDetailView pair={r.pair} inference={r.inference} environment={r.environment} purpose={r.purpose} />
  }
  // 라이브(DB 연결)에서는 예시 쌍을 보이지 않는다.
  notFound()
}
