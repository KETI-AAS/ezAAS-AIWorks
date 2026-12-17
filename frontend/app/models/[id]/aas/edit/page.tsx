import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AasEditLayout } from "@/components/registry/aas-edit-layout"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { entryTitle } from "@/lib/works/entry-title"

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
  if (!found.data) return { title: entryTitle("model-aas", null) }
  return { title: entryTitle("model-aas", found.data.name) }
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
      attachmentsVersionId={catalogModelVersion(found.data.id)}
    />
  )
}
