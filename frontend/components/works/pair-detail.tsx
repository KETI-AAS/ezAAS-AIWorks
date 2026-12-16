import { ArrowRight, ArrowRightLeft, Boxes, Database, Factory, Gauge, Target } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { DatasetNameSub } from "@/components/works/dataset-name"
import { InferAction } from "@/components/works/infer-action"
import { SetCurrentModel } from "@/components/works/set-current-model"
import { MetricHelp } from "@/components/works/metric-help"
import { StatusTag } from "@/components/works/primitives"
import type { PairPageData } from "@/lib/data-source/contract"
import { imageSrc, labelCount, samplesText } from "@/lib/works/catalog-rules"
import { frameworkWord } from "@/lib/works/framework-word"
import { inferenceView } from "@/lib/works/inference-entry"
import { useCaseOf } from "@/lib/works/plain"

const VALIDATION_KO = { Validated: "검증 완료", Warnings: "확인 필요", Unvalidated: "검증 전" } as const
const ACCESS_KO = { Public: "누구나 사용", Restricted: "사내 한정", Private: "비공개" } as const

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-0">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[15px] font-medium break-words">{value || "—"}</dd>
    </div>
  )
}

function Metric({ label, value, accent = false, helpAlign = "start" }: { label: string; value: string; accent?: boolean; helpAlign?: "start" | "end" }) {
  return (
    <div className={accent ? "rounded-xl border border-primary/30 bg-primary/5 px-4 py-3" : "rounded-xl border border-border bg-card px-4 py-3"}>
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <span>{label}</span>
        <MetricHelp label={label} align={helpAlign} />
      </div>
      <p className={accent ? "mt-1 text-xl font-bold tabular-nums text-primary" : "mt-1 text-xl font-semibold tabular-nums"}>{value}</p>
    </div>
  )
}

export function PairDetailView({ pair, performance, inference, fields }: PairPageData) {
  const { model, dataset } = pair
  const notReadyReason = inferenceView(inference)?.reason
  const datasetImage = imageSrc(dataset.image)
  const modelImage = imageSrc(model.image)
  const labels = labelCount(dataset)
  const useCase = useCaseOf(model.task)
  const input = model.inputs[0]
  const output = model.outputs[0]

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 md:px-8">
      <SetCurrentModel modelId={model.id} />
      <header className="rounded-2xl border border-primary/20 bg-card p-6 shadow-sm md:p-8">
        <nav aria-label="위치" className="text-sm font-medium text-primary"><Link href="/pairs" className="hover:underline">AI Asset Pair</Link></nav>
        <div className="mt-3 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">{dataset.name}로 배운 {model.name}</h1>
            <p className="max-w-3xl text-[15px] leading-relaxed text-muted-foreground">학습 데이터, 모델 성능과 입출력 정보를 한눈에 확인하세요.</p>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-[13px] font-medium text-primary">{VALIDATION_KO[pair.validation]}</span>
              {fields.access ? <StatusTag tone="neutral">{ACCESS_KO[pair.access]}</StatusTag> : null}
            </div>
          </div>
          <InferAction href={`/models/${model.id}/deploy`} entry={inference} className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 md:self-auto">추론하기 <ArrowRight aria-hidden className="size-4" /></InferAction>
        </div>
      </header>

      <section aria-label="주요 정보" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Model Task" value={pair.task} />
        <Metric label="Framework" value={frameworkWord(model.framework)} />
        <Metric label="Model Version" value={model.version} />
        <Metric label={pair.metric?.label ?? "대표 지표"} value={pair.metric?.value ?? "아직 없음"} accent helpAlign="end" />
      </section>

      <section aria-labelledby="pair-assets-title" className="rounded-2xl border border-primary/15 bg-card p-5 md:p-6">
        <h2 id="pair-assets-title" className="mb-4 flex items-center gap-2 text-lg font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><ArrowRightLeft aria-hidden className="size-4" /></span> 연결된 자산</h2>
        <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]">
          <Link href={`/datasets/${dataset.id}`} className="flex min-w-0 items-center gap-4 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/35">
            {datasetImage ? <Image src={datasetImage} alt="" width={88} height={88} className="size-20 shrink-0 rounded-lg object-cover" /> : null}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium text-primary"><Database aria-hidden className="size-4" /> AI Dataset</span>
              <span className="mt-1 block font-semibold leading-snug">{dataset.name}</span>
              <DatasetNameSub dataset={dataset} />
              <span className="mt-1 block text-sm text-muted-foreground">{samplesText(dataset.totalSamples)}{labels !== null ? ` · ${dataset.classCount || labels}종 라벨` : ""}</span>
            </span>
          </Link>
          <span className="flex items-center justify-center gap-1 px-3 text-sm font-medium text-muted-foreground">학습 <ArrowRight aria-hidden className="size-4 max-lg:rotate-90" /></span>
          <Link href={`/models/${model.id}`} className="flex min-w-0 items-center gap-4 rounded-xl border border-primary/25 bg-card p-3 transition-colors hover:border-primary/50">
            {modelImage ? <Image src={modelImage} alt="" width={88} height={88} className="size-20 shrink-0 rounded-lg object-cover" /> : null}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium text-primary"><Boxes aria-hidden className="size-4" /> AI Model</span>
              <span className="mt-1 block font-semibold leading-snug">{model.name}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{useCase.inputKind} → {useCase.outputKind}</span>
            </span>
          </Link>
        </div>
      </section>

      <section aria-labelledby="context-title" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="context-title" className="text-xl font-semibold">적용 환경 및 배경</h2>
          <p className="text-sm text-muted-foreground">AI 모델과 데이터셋의 메타데이터를 기반으로 생성한 설명입니다.</p>
        </div>
        <div className="grid gap-6 rounded-2xl border border-border bg-card p-5 md:grid-cols-2 md:p-6">
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="flex items-center gap-3 text-lg font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><Factory aria-hidden className="size-5" /></span>
              적용 환경
            </h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">{dataset.traceability.additionalInfo || dataset.traceability.environmentConditions}</p>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="flex items-center gap-3 text-lg font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><Target aria-hidden className="size-5" /></span>
              활용 목적
            </h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">{model.purpose}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="details-title" className="flex flex-col gap-4">
        <h2 id="details-title" className="text-xl font-semibold">세부 사항</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Target aria-hidden className="size-4" /></span> 기본 정보</h3>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{pair.description}</p>
            <dl className="mt-4 border-t border-border">
              <Fact label="데이터셋" value={dataset.name} />
              <Fact label="모델" value={model.name} />
              <Fact label="적용 Task" value={pair.task} />
              <Fact label="검증 상태" value={VALIDATION_KO[pair.validation]} />
            </dl>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Gauge aria-hidden className="size-4" /></span> 학습 및 성능 요약</h3>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {performance ? performance.map((metric, index) => <Metric key={metric.label} label={metric.label} value={metric.value} accent={index === 0} helpAlign={index % 2 ? "end" : "start"} />) : <p className="col-span-2 text-[15px] text-muted-foreground">아직 없음</p>}
            </div>
            {model.hyperparameters.length > 0 ? (
              <dl className="mt-4 border-t border-border pt-1">
                {model.hyperparameters.slice(0, 4).map((item) => <Fact key={item.label} label={item.label} value={item.value} />)}
              </dl>
            ) : null}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Database aria-hidden className="size-4" /></span> 데이터셋 요약</h3>
            <dl className="mt-3">
              <Fact label="데이터 종류" value={dataset.dataType} />
              <Fact label="전체 샘플" value={samplesText(dataset.totalSamples)} />
              {labels !== null ? <Fact label="라벨 수" value={`${dataset.classCount || labels}종`} /> : null}
              <Fact label="라벨 유형" value={dataset.labelType} />
              <Fact label="파일 형식" value={dataset.storage.fileType} />
              <Fact label="생성일" value={dataset.createdAt} />
            </dl>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><ArrowRightLeft aria-hidden className="size-4" /></span> 입출력 요약</h3>
            <div className="mt-3 grid gap-5 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="mb-2 border-l-2 border-primary pl-3 text-sm font-semibold text-primary">입력</p>
                <dl><Fact label="형태" value={input?.type ?? model.input} /><Fact label="크기" value={input?.shape ?? "—"} /><Fact label="데이터" value={dataset.name} /></dl>
              </div>
              <div className="min-w-0">
                <p className="mb-2 border-l-2 border-primary pl-3 text-sm font-semibold text-primary">출력</p>
                <dl><Fact label="형태" value={output?.type ?? model.resultType} /><Fact label="크기" value={output?.shape ?? "—"} /><Fact label="결과" value={model.output} /><Fact label="출력 항목" value={model.outputItems.join(", ")} /></dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="다음 할 일" className="flex flex-col gap-5 rounded-2xl border border-primary/20 bg-card p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div>
          <p className="text-sm font-semibold text-primary">다음 할 일</p>
          <h2 className="mt-1 text-xl font-bold">{notReadyReason ? "이 Asset Pair의 모델은 아직 추론할 수 없어요" : "이 Asset Pair로 바로 추론해 보세요"}</h2>
          <p className="mt-1 text-[15px] text-muted-foreground">{notReadyReason ?? `${model.name}에 데이터를 넣고 결과를 확인할 수 있어요.`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/training?model=${model.id}`} className="rounded-lg px-4 py-2.5 text-[15px] font-medium text-primary hover:underline">내 데이터로 추가 학습</Link>
          <InferAction href={`/models/${model.id}/deploy`} entry={inference} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90">추론 해보기 <ArrowRight aria-hidden className="size-4" /></InferAction>
        </div>
      </section>
    </div>
  )
}
