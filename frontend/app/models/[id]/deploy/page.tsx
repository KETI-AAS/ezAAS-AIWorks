import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { InferenceWorkbench } from "@/components/inference/inference-workbench"
import { UnregisteredModel } from "@/components/inference/unregistered-model"
import { isFileField } from "@/lib/inference/contract"
import { loadContract } from "@/lib/inference/contract-source"
import { engineLineOf } from "@/lib/inference/engine-line"
import { withFileRanges } from "@/lib/inference/file-ranges"
import { loadDevSeedContract } from "@/lib/inference/dev-seed-contract"
import { loadReferenceRows } from "@/lib/inference/reference-source"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { loadSampleScreenRows } from "@/lib/inference/sample-source"
import { getModel } from "@/lib/registry-data"
import { getCatalogModel } from "@/lib/registry/catalog"
import { supportedFramework } from "@/lib/registry/detail-view"
import { laterVersionLine } from "@/lib/registry/later-version"
import { isUnregisteredDeploy, registeredVersionOf, resolveDeployTarget } from "@/lib/registry/deploy-target"

// 연결 값(DE_BINDINGS · 등록 서비스 행)과 계약을 요청 때 읽는다. 빌드 때 고정하면 안 된다.
export const dynamic = "force-dynamic"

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

// 머리 줄은 상세 화면 「지원 환경」 과 같은 값(같은 읽기 · 같은 고침 반영). 파일 열 범위는 추론하는 버전이 등록 때 버전일 때만. 실패 · 값 없음은 빈 값.
async function catalogFor(versionId: number | null, runVersionId: number | undefined) {
  const none = { engineLine: null, ranges: undefined }
  if (versionId === null) return none
  try {
    const r = await getCatalogModel(versionId)
    if (r.kind !== "ok") return none
    return {
      engineLine: engineLineOf(supportedFramework(r.data.framework, r.data.overrides).text, r.data.algorithm),
      ranges: runVersionId === r.data.first_version_id ? r.data.input_ranges : undefined,
    }
  } catch {
    return none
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

  // 등록 행이 없는 올린 판(reg-<판>)은 404 가 아니라 안내 — 엔진에만 있는 판이다. 견본 id 의 없음은 그대로 404.
  if (isUnregisteredDeploy(id, target)) return <UnregisteredModel versionId={registeredVersionOf(id) as number} />
  if (target.kind === "not_found") notFound()
  if (target.kind === "unavailable") throw new Error(target.message)
  const { model, binding } = target
  // 머리 「프레임워크 · 알고리즘」 줄: 등록 판만, 계약 읽기와 나란히. 읽지 못하거나 값이 없으면 줄이 없다(화면을 막지 않는다).
  const [loaded, { engineLine, ranges }] = await Promise.all([
    binding ? loadContract(binding.versionId) : loadDevSeedContract(id),
    catalogFor(target.kind === "registered" ? registeredVersionOf(id) : null, binding?.versionId),
  ])
  const contract = withFileRanges(loaded, ranges)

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
      engineLine={engineLine}
      datasetName={target.kind === "registered" ? (target.datasetName ?? null) : null}
      laterLine={target.kind === "registered" && target.registeredVersionId !== undefined && target.registeredVersionId !== target.binding.versionId
          ? laterVersionLine(target.registeredVersionId)
          : null}
    />
  )
}
