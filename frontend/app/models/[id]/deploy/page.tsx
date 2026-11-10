import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { InferenceWorkbench } from "@/components/inference/inference-workbench"
import { isFileField } from "@/lib/inference/contract"
import { loadContract } from "@/lib/inference/contract-source"
import { loadDevSeedContract } from "@/lib/inference/dev-seed-contract"
import { loadReferenceRows } from "@/lib/inference/reference-source"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { loadSampleScreenRows } from "@/lib/inference/sample-source"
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

  // 테스트 줄: 올린 판은 묶음의 기준 입력(등록 서비스), 견본 모델은 견본 CSV. 파일 칸이 있으면 표가 없어 읽지 않는다.
  // 기준 입력을 기다리지 않고 먼저 그린다 — 그 칸만 Suspense 로 나중에(저장소가 멈춰도 화면 전체가 늦지 않게).
  let sampleRows: Promise<SampleRows | null> | null = null
  if (contract.ok && !contract.contract.inputs.some(isFileField)) {
    const inputs = contract.contract.inputs
    sampleRows =
      target.kind === "registered" ? loadReferenceRows(target.binding.versionId, inputs) : loadSampleScreenRows(id, inputs)
  }

  return (
    <InferenceWorkbench
      model={model}
      binding={binding}
      contract={contract}
      sampleRows={sampleRows}
    />
  )
}
