import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { InferenceWorkbench } from "@/components/inference/inference-workbench"
import { bindingFor } from "@/lib/de/bindings"
import { loadContract } from "@/lib/inference/contract-source"
import { loadDevSeedContract } from "@/lib/inference/dev-seed-contract"
import { SAMPLE_NOTES } from "@/lib/inference/sample-notes"
import { loadSampleRows } from "@/lib/inference/sample-source"
import { getModel } from "@/lib/registry-data"

// 연결 값(DE_BINDINGS)과 AAS 계약을 요청 때 읽는다. 빌드 때 고정하면 안 된다.
export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const model = getModel(id)

  if (!model) return { title: "추론 · Model Not Found" }

  return {
    title: `${model.name} 추론`,
    description: `${model.name} 모델의 일회용 추론 환경`,
  }
}

export default async function ModelDeployPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const model = getModel(id)

  if (!model) notFound()
  const binding = bindingFor(id)
  const contract = binding ? await loadContract(binding.versionId) : await loadDevSeedContract(id)

  const loaded = contract.ok ? await loadSampleRows(id, contract.contract.inputs) : null
  const note = SAMPLE_NOTES[id] ?? ""
  const sampleRows = !loaded ? null : "rows" in loaded ? { rows: loaded.rows, note } : { rows: [], note, missing: loaded.missing }

  return (
    <InferenceWorkbench
      model={{ id: model.id, name: model.name }}
      binding={binding}
      contract={contract}
      sampleRows={sampleRows}
    />
  )
}
