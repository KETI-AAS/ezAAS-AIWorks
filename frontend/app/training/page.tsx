import type { Metadata } from "next"
import { Suspense } from "react"

import { NotYet } from "@/components/works/not-yet"
import { Training } from "@/components/works/training"
import { dataSource } from "@/lib/data-source"
import type { TrainRegisterDraft } from "@/lib/data-source/contract"
import { sourceKind } from "@/lib/data-source/fields"

export const metadata: Metadata = {
  title: "내 데이터로 학습 · AI Works",
  description: "기존 AI를 바탕으로 우리 라인 데이터를 더 학습시켜 새 버전을 만들어 보세요.",
}

async function register(jobId: number, draft: TrainRegisterDraft) {
  "use server"
  return (await dataSource()).trainRegister(jobId, draft)
}

export default async function TrainingPage() {
  const training = await (await dataSource()).training()
  if (training.state !== "ok") return <NotYet />
  return (
    <Suspense>
      <Training data={training.data} register={register} mode={sourceKind()} />
    </Suspense>
  )
}
