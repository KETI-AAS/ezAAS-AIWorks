import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AasEditLayout } from "@/components/registry/aas-edit-layout"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("model")).map((id) => ({ id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const found = await (await dataSource()).aasEdit("model", id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: "Model Not Found" }
  return { title: `${found.data.name} · AAS 모델 수정` }
}

export default async function ModelAasEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const found = await (await dataSource()).aasEdit("model", id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()

  return (
    <AasEditLayout
      entityId={found.data.id}
      entityKind="model"
      title={found.data.name}
      listLabel="AI Model"
      listHref="/models"
      backHref={`/models/${found.data.id}`}
      versionMeta={found.data.versions}
      env={found.data.env}
    />
  )
}
