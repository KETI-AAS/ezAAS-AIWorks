import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { NotYet } from "@/components/works/not-yet"
import { PairDetailView } from "@/components/works/pair-detail"
import { dataSource } from "@/lib/data-source"
import { entryTitle } from "@/lib/works/entry-title"

export async function generateStaticParams() {
  return (await (await dataSource()).staticIds("pair")).map((id) => ({ id }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const found = await (await dataSource()).pair(id)
  if (found.state !== "ok") return { title: "아직 없음 · AI Works" }
  if (!found.data) return { title: entryTitle("pair", null) }
  return {
    title: entryTitle("pair", found.data.pair.title),
    description: found.data.pair.description,
  }
}

export default async function PairPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const found = await (await dataSource()).pair(id)
  if (found.state !== "ok") return <NotYet />
  if (!found.data) notFound()
  return <PairDetailView {...found.data} />
}
