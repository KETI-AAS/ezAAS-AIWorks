import type { Metadata } from "next"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"

import { TrainingWorkbench, type TrainingCatalog } from "@/components/deploy-engine/training/training-workbench"
import { loadCatalogModels } from "@/lib/api/registry-engine-catalog"
import { isDatasetEngineLive, isRegistryEngineLive } from "@/lib/config"
import { listRegistrations } from "@/lib/registry/registrations"

export const metadata: Metadata = {
  title: "AI 학습 시작",
  description:
    "등록된 AI 모델을 사용하여 내 데이터를 추가 학습(Fine-tuning)하고 새로운 모델을 생성하세요.",
}

// 라이브(RegistryEngine 연결)면 요청 때 DB 의 등록 모델을 읽는다. DatasetEngine 연결 여부도 요청 때 정한다.
export const dynamic = "force-dynamic"

/** 라이브: 1단계 모델 목록(DB) + 학습 잡에 쓰는 쌍 번호 · 판 번호(등록 행). */
async function loadTrainingCatalog(): Promise<TrainingCatalog> {
  const [models, regs] = await Promise.all([loadCatalogModels(), listRegistrations()])
  const choices =
    regs.kind === "ok"
      ? regs.items.map((i) => ({
          composition: i.aas_composition_id,
          versionId: i.ai_model_version_id,
          name: i.name,
          versionLabel: i.aas_version_label,
        }))
      : []
  if (!models.ok) return { models: [], datasetNames: {}, choices, error: models.message }
  const error = regs.kind === "ok" ? undefined : "등록된 모델 정보를 읽지 못해 학습을 시작할 수 없습니다."
  return { models: models.data.models, datasetNames: models.data.datasetNames, choices, error }
}

// 주소의 model=reg-N 이면 1단계에서 그 모델을 고른 채로 연다(모델 상세의 「이 모델로 학습」).
export default async function TrainingStartPage({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const datasetEngineLive = isDatasetEngineLive()
  if (!isRegistryEngineLive() || !datasetEngineLive) {
    return <CatalogLoadError title="학습을 시작할 수 없습니다" message="RegistryEngine과 DatasetEngine 연결 설정이 필요합니다." />
  }
  const { model } = await searchParams
  const preselect = typeof model === "string" ? model : undefined
  return <TrainingWorkbench catalog={await loadTrainingCatalog()} preselect={preselect} datasetEngineLive={datasetEngineLive} />
}
