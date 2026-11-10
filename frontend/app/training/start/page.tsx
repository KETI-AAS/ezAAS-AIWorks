import type { Metadata } from "next"

import type { ModelChoices } from "@/components/training/train-model-section"
import { TrainWorkbench } from "@/components/training/train-workbench"
import { listRegistrations } from "@/lib/registry/registrations"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "학습 넣기 — AI Model Registry",
  description: "엔진에 학습을 넣고 상태를 봅니다.",
}

export default async function TrainingStartPage() {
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
  return <TrainWorkbench models={models} />
}
