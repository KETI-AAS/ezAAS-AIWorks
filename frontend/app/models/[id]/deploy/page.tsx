import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { InferenceWorkbench } from "@/components/inference/inference-workbench"
import { loadContract } from "@/lib/inference/contract-source"
import { loadDevSeedContract } from "@/lib/inference/dev-seed-contract"
import { SAMPLE_NOTES } from "@/lib/inference/sample-notes"
import { loadSampleRows } from "@/lib/inference/sample-source"
import { getModel } from "@/lib/registry-data"
import { registeredVersionOf, resolveDeployTarget } from "@/lib/registry/deploy-target"

// 연결 값(DE_BINDINGS · 등록 서비스 행)과 계약을 요청 때 읽는다. 빌드 때 고정하면 안 된다.
export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const version = registeredVersionOf(id)
  if (version !== null) return { title: `올린 모델 판 ${version} 추론` }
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
  // 견본 id 는 DE_BINDINGS, 올린 판(reg-<판>)은 등록 서비스 행에서 연결을 얻는다.
  const target = await resolveDeployTarget(id)

  if (target.kind === "not_found") notFound()
  if (target.kind === "unavailable") throw new Error(target.message)
  const { model, binding } = target
  const contract = binding ? await loadContract(binding.versionId) : await loadDevSeedContract(id)

  // 견본 CSV 는 견본 모델에만 있다. 올린 판에는 견본 행이 없다.
  const loaded = target.kind === "sample" && contract.ok ? await loadSampleRows(id, contract.contract.inputs) : null
  const note = SAMPLE_NOTES[id] ?? ""
  const sampleRows = !loaded ? null : "rows" in loaded ? { rows: loaded.rows, note } : { rows: [], note, missing: loaded.missing }

  return (
    <InferenceWorkbench
      model={model}
      binding={binding}
      contract={contract}
      sampleRows={sampleRows}
    />
  )
}
