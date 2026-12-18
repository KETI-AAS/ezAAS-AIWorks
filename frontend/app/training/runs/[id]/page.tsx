import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { NotYet } from "@/components/works/not-yet"
import { ResultStep } from "@/components/works/training-steps/result-step"
import { dataSource } from "@/lib/data-source"

export const metadata: Metadata = { title: "학습 기록 · AI Works" }

// 실제 모드는 staticIds 가 비어 요청 때 그린다. 정적 경로로 두면 next build 판에서 실제 자료 읽기가
// DYNAMIC_SERVER_USAGE 500 이 된다(dev 에서는 안 보임). 견본 모드도 요청 때 그려도 같다.
export const dynamic = "force-dynamic"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("trainRun")).map((id) => ({ id }))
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
      <ResultStep run={snapshot} base={null} split={null} exampleHref={null} onRestart={null} modelHref={null} />
    </div>
  )
}
