import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getDataset, getModel, models } from "@/lib/registry-data"
import { MockBanner, MODEL_SAMPLE_TEXT } from "@/components/mock-banner"
import { ModelDetail } from "@/components/model/model-detail"
import { CatalogDetailNotice, RealRowNote } from "@/components/registry/catalog-detail-notice"
import { DetailFrame } from "@/components/registry/detail-frame"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { inferViewOfEntry } from "@/lib/inference/readiness-reason"
import { aasEnvironmentFor, modelAtVersion, toAasEnvironment, toDataset } from "@/lib/registry/catalog-adapter"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { getCatalogDataset, getCatalogModel } from "@/lib/registry/catalog"

// 연결 값(DE_BINDINGS)과 AAS 계약을 요청 때 읽는다. 빌드 때 고정하면 안 된다.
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
    return r.kind === "ok" ? { title: `${r.data.name} · 모델`, description: r.data.description ?? undefined } : { title: "모델" }
  }
  const model = getModel(id)
  if (!model) return { title: "모델을 찾을 수 없습니다" }
  return {
    title: `${model.name} · 모델`,
    description: model.description,
  }
}

// 진짜 줄(`reg-<버전 번호>`): 그 버전이 속한 모델을 등록 서비스 읽기 길에서 읽고(모델 · 짝 · AAS · 데이터셋) 그 버전을 고른 채로 보인다.
// 첫 버전 번호로 만든 옛 주소는 그 모델의 첫 버전을 고른 상세다 — 같은 규칙이라 따로 다루지 않는다.
async function RegisteredModelPage({ id, versionId }: { id: string; versionId: number }) {
  const r = await getCatalogModel(versionId)
  if (r.kind === "not_found") notFound()
  if (r.kind !== "ok") return <CatalogDetailNotice what="모델" listHref="/models" code={r.kind === "error" ? r.code : undefined} />
  const d = r.data
  const ds = d.dataset ? await getCatalogDataset(d.dataset.ai_dataset_id) : null
  const env = aasEnvironmentFor("model", toAasEnvironment(d.environment))
  const inference = await inferenceEntryFor(id)
  const { model, selected } = modelAtVersion(d, versionId)
  return (
    <DetailFrame kind="모델" name={model.name} withName={ds?.kind === "ok" ? ds.data.name : undefined} listHref="/models" next={nextFor(id, inference)}>
      <RealRowNote>
        등록소에 있는 값입니다. 등록 때 받지 않은 항목(개요 · 지원 환경 · 학습 결과 그래프 · 산업 · 내려받기 수 등)은 「—」 · 「수치 없음」 으로 표시합니다.
        {d.environment_omitted === "too_large" ? " AAS 용량이 커서 표시하지 않습니다." : ""}
      </RealRowNote>
      <ModelDetail
        model={model}
        inference={inference}
        dataset={ds?.kind === "ok" ? toDataset(ds.data) : undefined}
        aas={env ? { env, versionLabel: d.pair?.aas_version_label ?? null } : null}
        selectedVersion={selected}
        registered={{ versionId: d.first_version_id, overrides: d.overrides }}
      />
    </DetailFrame>
  )
}

// 「다음 할 일」: 추론해보기(꺼진 까닭은 모델 상세의 「추론 준비 안 됨」 과 같은 판정) · 이 모델로 학습
function nextFor(id: string, inference: Awaited<ReturnType<typeof inferenceEntryFor>>) {
  return {
    title: "이 모델로 추론해 보거나 이어서 학습해 보세요",
    description: "추론해보기는 모델에 입력을 넣어 결과를 봅니다. 학습은 내 데이터로 이 모델을 이어서 학습시키는 화면으로 갑니다.",
    modelId: id,
    inference: inferViewOfEntry(inference),
    trainModelId: id,
    trainLabel: "이 모델로 학습",
  }
}

export default async function ModelPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const versionId = catalogModelVersion(id)
  if (versionId !== null) return RegisteredModelPage({ id, versionId })
  const model = getModel(id)
  if (!model) notFound()
  const inference = await inferenceEntryFor(id)
  return (
    <DetailFrame kind="모델" name={model.name} withName={getDataset(model.datasetId)?.name} listHref="/models" next={nextFor(id, inference)}>
      <MockBanner>{MODEL_SAMPLE_TEXT}</MockBanner>
      <ModelDetail model={model} inference={inference} />
    </DetailFrame>
  )
}
