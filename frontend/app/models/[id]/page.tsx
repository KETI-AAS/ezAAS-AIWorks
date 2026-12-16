import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { ModelDetailView } from "@/components/works/model-detail"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"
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
  const found = await (await dataSource()).model(id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: entryTitle("model", null) }
  return {
    title: entryTitle("model", found.data.model.name),
    description: found.data.model.description,
  }
}

export default async function ModelPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const found = await (await dataSource()).model(id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()
  return <ModelDetailView {...found.data} />
}
