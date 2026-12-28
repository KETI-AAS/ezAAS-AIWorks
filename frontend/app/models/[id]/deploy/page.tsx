import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Inference } from "@/components/works/inference"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
import { sourceKind } from "@/lib/data-source/fields"
import { jobIdOf } from "@/lib/works/table-infer/run"

// 실제 모드는 staticIds 가 비어 요청 때 그린다. 정적 경로로 두면 next build 판에서 실제 자료 읽기가
// DYNAMIC_SERVER_USAGE 500 이 된다(dev 에서는 안 보임). 견본 모드도 요청 때 그려도 같다.
export const dynamic = "force-dynamic"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("inference")).map((id) => ({ id }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const found = await (await dataSource()).inference(id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: "추론 · AI Works" }
  const { model } = found.data
  return {
    title: `${model.name} 추론 해보기 · AI Works`,
    description: `${model.name}에 사진이나 데이터를 넣고 결과를 바로 확인해 보세요.`,
  }
}

export default async function ModelDeployPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params
  // 알림이 주는 ?job=<번호> — 그 작업을 다시 보인다.
  const jobId = jobIdOf((await searchParams).job)
  const found = await (await dataSource()).inference(id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()
  return <Inference {...found.data} mode={sourceKind()} jobId={jobId} />
}
