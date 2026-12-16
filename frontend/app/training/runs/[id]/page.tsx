import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { NotYet } from "@/components/works/not-yet"
import { ResultStep } from "@/components/works/training-steps/result-step"
import { dataSource } from "@/lib/data-source"
import type { TrainRegisterDraft } from "@/lib/data-source/contract"

export const metadata: Metadata = { title: "학습 기록 · AI Works" }

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("trainRun")).map((id) => ({ id }))
}

async function register(jobId: number, draft: TrainRegisterDraft) {
  "use server"
  return (await dataSource()).trainRegister(jobId, draft)
}

export default async function TrainRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await (await dataSource()).trainRun(id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()
  const { snapshot } = found.data
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8 px-4 py-10 md:px-8">
      <header className="flex flex-col gap-2">
        <p className="text-[15px] font-medium text-primary">내 데이터로 학습</p>
        <h1 className="text-3xl font-bold tracking-tight">학습 기록 {snapshot.jobId}</h1>
      </header>
      <ResultStep run={snapshot} base={null} split={null} exampleHref={null} register={register} onRestart={null} modelHref={null} />
    </div>
  )
}
