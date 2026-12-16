"use client"

import { ArrowRight, CalendarDays, Database, GraduationCap, SlidersHorizontal } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import type { Model } from "@/lib/data-source/contract"
import { useTrainingHistory } from "@/lib/works/training-history"

export function MyPage({ models }: { models: Model[] }) {
  const history = useTrainingHistory()
  const modelCount = new Set(history.map((entry) => entry.modelId)).size

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-10 md:px-8">
      <header className="flex flex-col gap-4 border-b border-border pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">마이페이지</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">내 데이터로 학습한 AI</h1>
          <p className="mt-3 text-[15px] text-muted-foreground">이 브라우저에서 완료한 데모 추가 학습 기록을 모아 볼 수 있어요.</p>
        </div>
        <Link href="/training" className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90">
          새 학습 시작 <ArrowRight aria-hidden className="size-4" />
        </Link>
      </header>

      <section aria-label="내 학습 요약" className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">완료한 학습</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-primary">{history.length}회</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">학습에 사용한 기본 모델</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-primary">{modelCount}개</p>
        </div>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="my-training-title">
        <h2 id="my-training-title" className="text-xl font-bold">학습 기록</h2>
        {history.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-border bg-card p-8">
            <span className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><GraduationCap aria-hidden className="size-6" /></span>
            <div>
              <h3 className="text-lg font-semibold">아직 완료한 학습이 없어요</h3>
              <p className="mt-1 text-[15px] text-muted-foreground">기본 AI를 고르고 내 데이터를 올려 학습을 완료하면 여기에 나타나요.</p>
            </div>
            <Link href="/training" className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">내 데이터로 학습하기 <ArrowRight aria-hidden className="size-4" /></Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {history.map((entry) => {
              const source = models.find((m) => m.id === entry.modelId)
              return (
                <li key={entry.id} className="rounded-2xl border border-border bg-card p-5 md:p-6">
                  <div className="flex flex-col gap-5 md:flex-row md:items-start">
                    <div className="flex min-w-0 flex-1 items-start gap-4">
                      <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-primary/10">
                        {source?.image ? <Image src={source.image} alt="" fill sizes="64px" className="object-cover" /> : <GraduationCap aria-hidden className="m-4 size-8 text-primary" />}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-primary">데모 학습 완료</span>
                        <h3 className="mt-1 text-lg font-bold leading-snug">{entry.modelName} {entry.version}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">기본 모델: {source?.name ?? entry.modelName}{source ? ` ${source.version}` : ""}</p>
                      </div>
                    </div>
                    <time dateTime={entry.completedAt} className="flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDays aria-hidden className="size-4" />{new Date(entry.completedAt).toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</time>
                  </div>
                  <div className="mt-5 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                    <p className="flex min-w-0 items-center gap-2"><Database aria-hidden className="size-4 shrink-0 text-primary" /><span className="text-muted-foreground">학습 파일</span><span className="truncate font-semibold" title={entry.fileName}>{entry.fileName}</span></p>
                    <p className="flex items-center gap-2"><SlidersHorizontal aria-hidden className="size-4 shrink-0 text-primary" /><span className="text-muted-foreground">학습 설정</span><span className="font-semibold">{entry.mode === "quick" ? "빠른 학습" : "정밀 학습"} · {entry.epoch} Epoch</span></p>
                    {entry.splitRatio ? <p className="text-muted-foreground sm:col-span-2">데이터 분할 <span className="ml-1 font-semibold text-foreground">Train {entry.splitRatio[0]}% · Val {entry.splitRatio[1]}% · Test {entry.splitRatio[2]}%</span></p> : null}
                  </div>
                  {source ? (
                    <div className="mt-5 flex flex-wrap gap-3">
                      <Link href={`/models/${source.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">기본 모델 자세히 보기 <ArrowRight aria-hidden className="size-4" /></Link>
                      <Link href={`/training?model=${source.id}`} className="text-sm font-medium text-muted-foreground hover:text-primary">이 모델로 다시 학습</Link>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <p className="text-sm text-muted-foreground">데모 학습 기록은 이 브라우저에 저장됩니다. 새 모델 파일은 생성되거나 Model Hub에 등록되지 않습니다.</p>
    </div>
  )
}
