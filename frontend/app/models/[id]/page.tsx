import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getDataset, getModel, models } from "@/lib/registry-data"
import { MockBanner, MODEL_SAMPLE_TEXT } from "@/components/mock-banner"
import { ModelDetail } from "@/components/model/model-detail"
import { CatalogDetailNotice, RealRowNote } from "@/components/registry/catalog-detail-notice"
import { inferenceEntryFor } from "@/lib/inference/readiness"
import { aasEnvironmentFor, modelAtVersion, toAasEnvironment, toDataset, versionFilesAt } from "@/lib/registry/catalog-adapter"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { engineIoOf, supportedFramework } from "@/lib/registry/detail-view"
import { loadContract } from "@/lib/inference/contract-source"
import { deViewerId } from "@/lib/de/config"
import { getCatalogDataset, getCatalogModel } from "@/lib/registry/catalog"
import type { CatalogDatasetDetail } from "@/lib/registry/catalog-types"
import type { DatasetHints } from "@/lib/register/conflict-candidates"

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
  // 입력 칸은 명판이 아니라 고른 버전의 엔진 입력 계약에서 읽는다
  const [inference, contract] = await Promise.all([inferenceEntryFor(id), loadContract(versionId)])
  const { model, selected } = modelAtVersion(d, versionId)
  return (
    <>
      <RealRowNote>
        등록소에 있는 값입니다. 등록 때 받지 않았거나 비어 있는 항목(개요 · 적용 분야 · 학습 결과 그래프 · 산업 · 내려받기 수 등)은 「—」 · 「수치 없음」 으로 표시합니다.
        {d.environment_omitted === "too_large" ? " AAS 용량이 커서 표시하지 않습니다." : ""}
      </RealRowNote>
      <ModelDetail
        model={model}
        trainModelId={id}
        inference={inference}
        dataset={ds?.kind === "ok" ? toDataset(ds.data) : undefined}
        aas={env ? { env, versionLabel: d.pair?.aas_version_label ?? null, createdAt: d.pairs.find((p) => p.aas_identifier)?.created_at } : null}
        selectedVersion={selected}
        files={versionFilesAt(d, versionId)}
        trainLineage={d.lineage.find((x) => x.ai_model_version_id === versionId)}
        viewerId={deViewerId()}
        registered={{ versionId: d.first_version_id, overrides: d.overrides, visibility: d.visibility, trainingDataset: d.training_dataset, hints: ds?.kind === "ok" ? datasetHintsOf(ds.data) : undefined }}
        values={{
          io: engineIoOf(contract),
          framework: supportedFramework(d.framework, d.overrides),
          metrics: d.metrics,
          metricsFromAas: d.metrics_source === "aas",
          inputNotes: d.input_notes,
        }}
      />
    </>
  )
}

// 어긋남 고침 칸의 후보에 쓸 데이터셋 값
function datasetHintsOf(d: CatalogDatasetDetail): DatasetHints {
  const s = d.file_summary
  return { target: d.target, labels: d.label_classes, columns: s?.columnNames ?? [], fileLabels: s?.labels?.counts.map((c) => c.label) ?? [] }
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
    <>
      <MockBanner>{MODEL_SAMPLE_TEXT}</MockBanner>
      <ModelDetail model={model} trainModelId={id} inference={inference} />
    </>
  )
}
