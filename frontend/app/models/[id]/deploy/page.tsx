import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Inference } from "@/components/works/inference"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("model")).map((id) => ({ id }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const found = await (await dataSource()).model(id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: "추론 · AI Works" }
  const { model } = found.data
  return {
    title: `${model.name} 추론 해보기 · AI Works`,
    description: `${model.name}에 사진이나 데이터를 넣고 결과를 바로 확인해 보세요.`,
  }
}

export default async function ModelDeployPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const source = await dataSource()
  const [found, catalog] = await Promise.all([source.model(id), source.catalog()])
  if (found.state !== "ok" || catalog.state !== "ok") return <NotYet />
  if (!found.data || !found.data.dataset) notFound()
  return <Inference model={found.data.model} dataset={found.data.dataset} models={catalog.data.models} />
}
