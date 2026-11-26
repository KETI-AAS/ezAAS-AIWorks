import type { Metadata } from "next"

import type { ModelChoices } from "@/components/training/train-model-section"
import { TrainWorkbench } from "@/components/training/train-workbench"
import { listRegistrations } from "@/lib/registry/registrations"
import { parsePreselectArg } from "@/lib/training/preselect"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "학습 시작 — AAS AIWorks",
  description: "학습을 시작하고 진행 상태를 확인합니다.",
}

// 주소의 model=reg-N 은 모델 버전 번호 — 1단계에서 그 모델 · 버전을 고른 채로 연다(0168). 없으면 그대로.
export default async function TrainingStartPage({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const { model } = await searchParams
  const r = await listRegistrations()
  const models: ModelChoices = {
    rows:
      r.kind === "ok"
        ? r.items.map((i) => ({
            composition: i.aas_composition_id,
            versionId: i.ai_model_version_id,
            name: i.name,
            versionLabel: i.aas_version_label,
          }))
        : null,
  }
  return <TrainWorkbench models={models} preselect={parsePreselectArg(model)} />
}
