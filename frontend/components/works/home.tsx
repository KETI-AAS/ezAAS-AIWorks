import { ArrowRight, ArrowUpRight } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { InputOutput, PrimaryLink } from "@/components/works/primitives"
import type { Catalog } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { USE_CASES } from "@/lib/works/plain"

export function Home({ models, datasets, featuredModelId, fields }: Catalog) {
  const example = models.find((m) => m.id === featuredModelId)!
  const exampleData = datasets.find((d) => d.id === example.datasetId)
  // 체험 · 결과 예시 패널은 견본 출처에서만 그린다(실제 출처에는 예시 결과 · 체험 흐름의 값이 없다).
  const demo = fields.demoPanels

  const journey = [
    {
      title: "AI 모델 알아보기",
      body: "AI 모델의 기능과 입출력 정보, 학습에 사용된 데이터셋을 확인해요.",
      href: `/models/${example.id}`,
      cta: "모델 상세 보기",
    },
    {
      title: "AI 추론 체험하기",
      body: "예시 이미지 또는 내 이미지를 활용해 AI 모델의 결함 탐지 결과를 확인해요.",
      href: `/models/${example.id}/deploy`,
      cta: "추론 체험하기",
    },
    {
      title: "데이터 업로드 및 전처리",
      body: "내 데이터를 업로드하면 AI 학습에 적합한 형태로 자동 전처리해요.",
      href: `/training?model=${example.id}`,
      cta: "데이터 업로드",
    },
    {
      title: "현장 맞춤형 추가 학습",
      body: "전처리된 데이터로 모델을 추가 학습하고, 학습 전후의 성능을 비교해요.",
      href: `/training?model=${example.id}&view=result`,
      cta: "학습 결과 예시 보기",
    },
  ]

  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="border-b border-border bg-card">
        <div className={cn("mx-auto grid max-w-[1400px] gap-10 px-4 py-12 md:px-8 lg:py-16", demo && "lg:grid-cols-[1fr_1.1fr] lg:items-center")}>
          <div className="flex flex-col gap-6">
            <p className="text-[15px] font-medium text-primary">제조 현장을 위한 AI 체험 플랫폼</p>
            <h1 className="text-4xl font-bold leading-tight tracking-tight text-balance md:text-5xl">
              우리 현장에 맞는 AI, 직접 경험해 보세요.
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground text-pretty">
              제조 현장에 필요한 AI 모델을 찾아보고 직접 실행해 보세요.
              <br />
              내 데이터를 활용한 추가 학습으로 우리 현장에 맞는 AI 모델을 만들 수 있어요.
            </p>
            <div className="flex flex-wrap gap-3">
              <PrimaryLink href="/pairs">
                어떤 AI가 있는지 보기
                <ArrowRight aria-hidden className="size-4" />
              </PrimaryLink>
              {demo ? (
                <PrimaryLink href={`/models/${example.id}/deploy`} variant="outline">
                  예시 AI 바로 실행해 보기
                </PrimaryLink>
              ) : null}
            </div>
          </div>

          {demo ? (
          <figure className="flex flex-col gap-3">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-muted">
              <Image
                src={example.resultImage || "/placeholder.svg"}
                alt="자동차 외관 사진 위에 AI가 결함 위치를 상자로 표시한 결과 예시"
                width={1200}
                height={800}
                priority
                className="aspect-[3/2] w-full object-cover"
              />
              <span className="absolute left-4 top-4 rounded-full bg-card/95 px-3 py-1.5 text-sm font-medium shadow-sm">
                결과 예시
              </span>
            </div>
            <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
              <span>
                <strong className="font-semibold text-foreground">{example.name}</strong>가 차량 사진에서 결함 위치를 표시한
                모습
              </span>
              <span>샘플 이미지</span>
            </figcaption>
          </figure>
          ) : null}
        </div>
      </section>

      {/* Use cases */}
      <section className="mx-auto w-full max-w-[1400px] px-4 py-14 md:px-8">
        <div className="mb-8 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="text-3xl font-bold tracking-tight">어떤 문제를 해결하고 싶나요?</h2>
            <p className="text-lg text-muted-foreground">해결하고 싶은 문제를 선택하면 적합한 AI 모델을 찾아볼 수 있어요.</p>
          </div>
          <Link href="/models" className="inline-flex items-center gap-1 text-[15px] font-medium text-primary hover:underline">
            전체 AI 보기 <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {USE_CASES.map((u, i) => {
            const count = models.filter((m) => m.task === u.task).length
            return (
              <li key={u.task} className={i === 0 ? "md:col-span-2 xl:col-span-1 xl:row-span-2" : ""}>
                <Link
                  href={`/models?task=${encodeURIComponent(u.task)}`}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md"
                >
                  <div className={i === 0 ? "relative aspect-[16/9] xl:aspect-auto xl:flex-1" : "relative aspect-[16/7]"}>
                    <Image src={u.thumbnail || "/placeholder.svg"} alt="" fill sizes="(min-width:1280px) 33vw, 50vw" className="object-cover" />
                  </div>
                  <div className="flex flex-col gap-3 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-xl font-semibold">{u.problem}</h3>
                      <ArrowUpRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                    </div>
                    <p className="text-[15px] leading-relaxed text-muted-foreground">{`"${u.question}"`}</p>
                    <p className="text-sm text-foreground">
                      <span className="font-medium">{u.inputKind}</span>
                      <span className="text-muted-foreground">{" → "}</span>
                      <span className="font-medium">{u.outputKind}</span>
                      <span className="text-muted-foreground">{` · AI ${count}개`}</span>
                    </p>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Follow one example */}
      {demo && exampleData ? (
      <section className="border-y border-border bg-card">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-4 py-14 md:px-8 lg:grid-cols-[0.9fr_1.4fr]">
          <div className="flex flex-col gap-5">
            <p className="text-[15px] font-medium text-primary">AI 체험부터 내 데이터 학습까지</p>
            <h2 className="text-3xl font-bold tracking-tight text-balance">{example.name} 체험하기</h2>
            <p className="text-lg leading-relaxed text-muted-foreground text-pretty">자동차 외관의 결함 위치와 유형을 자동으로 탐지하는 AI 모델이에요.</p>
            <InputOutput input={example.input} output={example.output} inputLabel="입력값" outputLabel="출력값" />
            <p className="text-sm text-muted-foreground">
              학습 데이터:{" "}
              <Link href={`/datasets/${exampleData.id}`} className="font-medium text-primary hover:underline">
                {exampleData.name}
              </Link>
            </p>
          </div>
          <ol className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2">
            {journey.map((step, i) => (
              <li key={step.title} className="flex flex-col gap-3 bg-card p-6">
                <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="flex-1 text-[15px] leading-relaxed text-muted-foreground">{step.body}</p>
                <Link href={step.href} className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">
                  {step.cta} <ArrowRight aria-hidden className="size-4" />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>
      ) : null}

      {/* Register */}
      <section className="mx-auto w-full max-w-[1400px] px-4 py-14 md:px-8">
        <div className="grid gap-8 rounded-2xl bg-foreground p-8 text-background md:p-10 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
          <div className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold text-balance md:text-3xl">ezAAS Model Hub에 올린 모델이나 데이터가 있나요?</h2>
            <p className="text-[17px] leading-relaxed text-background/75">
              Model Hub에서 작성한 Instance에 모델과 데이터셋 파일을 연결해 AI Works 자산으로 등록할 수 있어요.
              <br />
              등록된 자산은 공개 설정에 따라 다른 사용자와 공유할 수 있어요.
            </p>
          </div>
          <div className="flex xl:justify-end">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-6 py-3.5 text-base font-semibold text-accent-foreground transition-transform hover:-translate-y-0.5"
            >
              내 자산 등록하러 가기 <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
