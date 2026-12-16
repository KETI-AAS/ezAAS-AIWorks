import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { InferenceWorkbench } from "@/components/deploy-engine/inference/inference-workbench"
import { UnregisteredModel } from "@/components/deploy-engine/inference/unregistered-model"
import { isFileField } from "@/lib/inference/contract"
import { loadContract } from "@/lib/inference/contract-source"
import { loadDevSeedContract } from "@/lib/inference/dev-seed-contract"
import { loadReferenceRows } from "@/lib/inference/reference-source"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { loadSampleScreenRows } from "@/lib/inference/sample-source"
import { ModelDeployWorkbench } from "@/components/registry-engine/model/model-deploy-workbench"
import { isRegistryEngineLive } from "@/lib/config"
import { getDataset, getModel, models } from "@/lib/registry-data"
import { laterVersionLine } from "@/lib/registry/later-version"
import { isUnregisteredDeploy, registeredVersionOf, resolveDeployTarget } from "@/lib/registry/deploy-target"

// 연결 값(등록 서비스 행)과 계약을 요청 때 읽는다. 빌드 때 고정하면 안 된다.
// RegistryEngine 이 연결돼 있으면(라이브) 등록한 모델(reg-<판>)만 DeployEngine 추론 작업대로 연다 — 예시 모델은 없다.
// 연결이 없으면 공통 front 의 예시 작업대를 그대로 쓴다.
export const dynamic = "force-dynamic"

export function generateStaticParams() {
  return isRegistryEngineLive() ? [] : models.map((model) => ({ id: model.id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const version = registeredVersionOf(id)
  if (version !== null) return { title: `등록한 모델 버전 ${version} 추론` }
  const model = getModel(id)

  if (!model) return { title: "추론 · 모델을 찾을 수 없습니다" }

  return {
    title: `${model.name} 추론`,
    description: "이 모델로 추론해 봅니다",
  }
}

export default async function ModelDeployPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!isRegistryEngineLive()) {
    const sample = getModel(id)
    if (!sample) notFound()
    const dataset = getDataset(sample.datasetId)
    if (!dataset) notFound()
    return <ModelDeployWorkbench model={sample} dataset={dataset} />
  }
  if (registeredVersionOf(id) === null) notFound()
  // 견본 id 는 DEPLOY_ENGINE_BINDINGS, 올린 판(reg-<판>)은 등록 서비스 행에서 연결을 얻는다.
  const target = await resolveDeployTarget(id)

  // 등록 행이 없는 올린 판(reg-<판>)은 404 가 아니라 안내 — 엔진에만 있는 판이다. 견본 id 의 없음은 그대로 404.
  if (isUnregisteredDeploy(id, target)) return <UnregisteredModel versionId={registeredVersionOf(id) as number} />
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
      target.kind === "registered" ? loadReferenceRows(target.registeredVersionId ?? target.binding.versionId, inputs) : loadSampleScreenRows(id, inputs)
  }

  return (
    <InferenceWorkbench
      model={model}
      binding={binding}
      contract={contract}
      sampleRows={sampleRows}
      laterLine={target.kind === "registered" && target.registeredVersionId !== undefined && target.registeredVersionId !== target.binding.versionId
          ? laterVersionLine(target.registeredVersionId)
          : null}
    />
  )
}
