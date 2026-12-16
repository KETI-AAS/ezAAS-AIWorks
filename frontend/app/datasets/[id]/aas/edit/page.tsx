import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AasEditLayout } from "@/components/registry/aas-edit-layout"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
import { entryTitle } from "@/lib/works/entry-title"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("dataset")).map((id) => ({ id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const found = await (await dataSource()).aasEdit("dataset", id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: entryTitle("dataset-aas", null) }
  return { title: entryTitle("dataset-aas", found.data.name) }
}

export default async function DatasetAasEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const found = await (await dataSource()).aasEdit("dataset", id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()

  return (
    <AasEditLayout
      entityId={found.data.id}
      entityKind="dataset"
      title={found.data.name}
      listLabel="AI Dataset"
      listHref="/datasets"
      backHref={`/datasets/${found.data.id}`}
      versionMeta={found.data.versions}
      env={found.data.env}
    />
  )
}
