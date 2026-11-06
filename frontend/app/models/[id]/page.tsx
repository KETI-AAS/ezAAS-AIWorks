import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getModel, models } from "@/lib/registry-data"
import { MockBanner, MODEL_SAMPLE_TEXT } from "@/components/mock-banner"
import { ModelDetail } from "@/components/model/model-detail"
import { inferenceEntryFor } from "@/lib/inference/readiness"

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
  const model = getModel(id)
  if (!model) notFound()
  const inference = await inferenceEntryFor(id)
  return (
    <>
      <MockBanner>{MODEL_SAMPLE_TEXT}</MockBanner>
      <ModelDetail model={model} inference={inference} />
    </>
  )
}
