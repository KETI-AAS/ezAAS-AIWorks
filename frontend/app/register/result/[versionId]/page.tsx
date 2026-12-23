import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"

import { NotYet } from "@/components/works/not-yet"
import { LiveResult } from "@/components/works/register-review/live-result"
import { dataSource } from "@/lib/data-source"
import { sourceKind } from "@/lib/data-source/fields"

export const metadata: Metadata = {
  title: "등록 결과 · AI Works",
  description: "등록한 모델과 데이터셋의 등록 결과와 추론 준비 상태를 다시 봐요.",
}

// 요청 때 읽는다. 빌드 때 굳히지 않는다.
export const dynamic = "force-dynamic"

export default async function RegistrationResultPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params
  if (!/^[1-9]\d*$/.test(versionId)) notFound()
  const source = await dataSource()
  if (!source.registration) return <NotYet />
  const found = await source.registration(Number(versionId))
  if (found.state !== "ok") return <NotYet />
  const { view, note } = found.data

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 md:px-8">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">자산 등록 결과</h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">버전 {versionId}</p>
      </header>
      {view ? (
        <LiveResult view={view} mode={sourceKind()} />
      ) : (
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-card p-8 text-center ring-1 ring-border">
          <h2 className="text-xl font-bold">이 등록 결과를 찾지 못했어요.</h2>
          {note ? <p className="text-[15px] text-muted-foreground">{note}</p> : null}
          <Link href="/register" className="rounded-lg px-4 py-2 text-[15px] font-semibold text-primary hover:bg-primary/10">
            자산 등록으로
          </Link>
        </section>
      )}
    </div>
  )
}
