import type { Metadata } from "next"

import { TrainRunStatus } from "@/components/training/train-run-status"

export const metadata: Metadata = {
  title: "학습 작업 — AAS AIWorks",
  description: "시작한 학습의 상태와 결과를 다시 봅니다.",
}

export default async function TrainRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const jobId = /^\d+$/.test(id) ? Number(id) : null
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">학습 작업 {id}</h1>
      {jobId === null ? <p className="text-sm text-destructive">올바른 작업 번호가 아닙니다.</p> : <TrainRunStatus jobId={jobId} />}
    </main>
  )
}
