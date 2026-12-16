import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { DatasetDetailView } from "@/components/works/dataset-detail"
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
  const found = await (await dataSource()).dataset(id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: entryTitle("dataset", null) }
  return {
    title: entryTitle("dataset", found.data.dataset.name),
    description: found.data.dataset.description,
  }
}

export default async function DatasetPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const found = await (await dataSource()).dataset(id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()
  return <DatasetDetailView {...found.data} />
}
