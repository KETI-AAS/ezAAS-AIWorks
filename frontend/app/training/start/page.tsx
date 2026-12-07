import type { Metadata } from "next"

import type { ModelChoices } from "@/components/training/train-model-section"
import { TrainWorkbench } from "@/components/training/train-workbench"
import { listCatalogModels } from "@/lib/registry/catalog"
import { listRegistrations } from "@/lib/registry/registrations"
import { buildModelCards } from "@/lib/training/model-cards"
import { parsePreselectArg } from "@/lib/training/preselect"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "모델 학습 — AAS AIWorks",
  description: "등록된 모델의 꼴 그대로 내 데이터로 다시 학습합니다.",
}

// 카탈로그를 못 읽은 까닭 한 줄.
function catalogErrorText(r: Exclude<Awaited<ReturnType<typeof listCatalogModels>>, { kind: "ok" }>): string {
  if (r.kind === "error") return r.message
  return r.kind === "not_found" ? "모델 목록 길을 찾지 못했습니다." : "등록 서버에 연결하지 못했습니다."
}

// 주소의 model=reg-N 은 모델 버전 번호 — 1단계에서 그 모델 · 버전을 고른 채로 연다(0168). 없으면 그대로.
export default async function TrainingStartPage({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const { model } = await searchParams
  const [r, catalog] = await Promise.all([listRegistrations(), listCatalogModels()])
  const models: ModelChoices = {
    rows:
      r.kind === "ok"
        ? r.items.map((i) => ({
            composition: i.aas_composition_id,
            versionId: i.ai_model_version_id,
            name: i.name,
            versionLabel: i.aas_version_label,
            trainingDataset: i.training_dataset ?? null,
          }))
        : null,
  }
  // 1단계 모델 카드(0189 C1). 카탈로그를 못 읽으면 지어내지 않고 까닭만 넘긴다.
  const cards = catalog.kind === "ok" ? buildModelCards(catalog.data, models.rows) : undefined
  const cardsError = catalog.kind === "ok" ? null : catalogErrorText(catalog)
  return <TrainWorkbench models={models} preselect={parsePreselectArg(model)} cards={cards} cardsError={cardsError} />
}
