import { ArrowRight, ChevronDown, Code2, Cpu, Database, Gauge, ScanSearch, Target } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { AttachmentList } from "@/components/registry-engine/registry/attachment-list"
import { DatasetNameSub } from "@/components/works/dataset-name"
import { InferAction, InferBadge } from "@/components/works/infer-action"
import { SetCurrentModel } from "@/components/works/set-current-model"
import { StoredFiles } from "@/components/works/stored-files"
import { MetricHelp } from "@/components/works/metric-help"
import { TrainingUsageCount } from "@/components/works/training-usage-count"
import { KeyValues, NextAction, PrimaryLink, TechDetails } from "@/components/works/primitives"
import type { ModelPageData } from "@/lib/data-source/contract"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import { imageSrc, labelCount, samplesText } from "@/lib/works/catalog-rules"
import { frameworkWord } from "@/lib/works/framework-word"
import { inferenceView } from "@/lib/works/inference-entry"
import { cn } from "@/lib/utils"
import { useCaseOf } from "@/lib/works/plain"

export function ModelDetailView({ model, dataset, inference, fields, files, related: allRelated, performance }: ModelPageData) {
  const uc = useCaseOf(model.task)
  const resultImage = imageSrc(model.resultImage)
  const datasetImage = imageSrc(dataset?.image)
  const labels = dataset ? labelCount(dataset) : null
  const photo = model.dataType === "이미지"
  const notReadyReason = inferenceView(inference)?.reason
  const related = allRelated.slice(0, 3)
  const classes = dataset?.distribution.filter((c) => c.value > 0) ?? []
  const primaryMetric = performance?.[0]
  const registeredVersion = catalogModelVersion(model.id) // 견본 줄은 null — 첨부 목록을 그리지 않는다

  return (
    <div className="flex flex-col">
      <SetCurrentModel modelId={model.id} />

      <section className="border-b border-border bg-card">
        <div className={cn("mx-auto grid max-w-[1400px] gap-8 px-4 py-9 md:px-8 lg:py-10", resultImage && "lg:grid-cols-[1.1fr_0.9fr]")}>
          <div className="flex flex-col gap-6">
            <nav aria-label="위치" className="text-sm text-muted-foreground">
              <Link href="/models" className="hover:underline">
                AI 찾아보기
              </Link>
              {" / "}
              <Link href={`/models?task=${encodeURIComponent(model.task)}`} className="hover:underline">
                {uc.problem}
              </Link>
            </nav>
            <div className="flex flex-col gap-3">
              <p className="text-[15px] font-medium text-primary">{uc.problem}</p>
              <h1 className="text-4xl font-bold tracking-tight text-balance md:text-5xl">{model.name}</h1>
              <p className="text-xl font-medium leading-relaxed text-pretty">{model.purpose}</p>
            </div>
            <p className="max-w-2xl text-[17px] leading-relaxed text-muted-foreground text-pretty">{model.description}</p>
            <div className="flex flex-wrap items-center gap-3">
              <InferBadge entry={inference} size="md" />
              {fields.industry ? <span className="text-sm text-muted-foreground">{model.industry} 현장용</span> : null}
              {fields.usage ? <TrainingUsageCount modelId={model.id} prominent /> : null}
            </div>
            <div className="flex flex-wrap gap-3">
              <InferAction href={`/models/${model.id}/deploy`} entry={inference} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
                {photo ? "내 사진으로 추론 해보기" : "추론 해보기"} <ArrowRight aria-hidden className="size-4" />
              </InferAction>
              <PrimaryLink href={`/training?model=${model.id}`} variant="outline">
                우리 데이터로 추가 학습
              </PrimaryLink>
            </div>
            {notReadyReason ? <p className="text-sm text-muted-foreground">{notReadyReason}</p> : null}
          </div>
          {resultImage ? (
          <figure className="flex flex-col gap-3">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-muted">
              <Image
                src={resultImage}
                alt={`${model.name}의 결과 예시: ${model.outputDescription}`}
                width={1200}
                height={800}
                priority
                className="aspect-[16/10] w-full object-cover"
              />
              <span className="absolute left-4 top-4 rounded-full bg-card/95 px-3 py-1.5 text-sm font-medium shadow-sm">
                이런 결과를 받아요 · 예시
              </span>
            </div>
            <figcaption className="text-[15px] text-muted-foreground">{model.outputDescription}</figcaption>
          </figure>
          ) : null}
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-10 px-4 py-12 md:px-8">
        <section className="rounded-2xl border border-border bg-card p-6 md:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Cpu aria-hidden className="size-5" /></span>
            <h2 className="text-2xl font-bold tracking-tight">모델 한눈에 보기</h2>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.35fr]">
            {[
              { label: "적용 Task", value: model.task, icon: Target },
              { label: "프레임워크", value: frameworkWord(model.framework), icon: Cpu },
              { label: "사용 언어", value: model.programLanguage, icon: Code2 },
              { label: "출력 형태", value: model.output, icon: ScanSearch },
            ].map(({ label, value, icon: Icon }, index) => (
              <div key={label} className={index === 0 ? "rounded-xl border border-primary/25 bg-primary/[0.08] p-5" : "rounded-xl border border-border bg-muted/35 p-5"}>
                <dt className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Icon aria-hidden className="size-4 text-primary" />{label}</dt>
                <dd className="mt-3 text-lg font-bold leading-snug text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 md:p-8">
          <div className="mb-6 flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Gauge aria-hidden className="size-5" /></span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight">등록 정보에 적힌 성능</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">
                학습 데이터에서 측정한 값이에요. 우리 데이터에서의 성능은 직접 확인해야 해요.
              </p>
            </div>
          </div>
          {performance === null ? <p className="text-[15px] text-muted-foreground">아직 없음</p> : null}
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" hidden={performance === null || undefined}>
            {primaryMetric ? (
              <div className="flex flex-col justify-between rounded-xl border border-primary/30 bg-primary/[0.08] p-6">
                <div>
                  <p className="text-sm font-semibold text-primary">대표 지표</p>
                  <p className="mt-3 flex items-center gap-1.5 text-lg font-semibold text-foreground">{primaryMetric.label}<MetricHelp label={primaryMetric.label} /></p>
                </div>
                <p className="mt-5 text-5xl font-bold tabular-nums tracking-tight text-primary">{primaryMetric.value}</p>
              </div>
            ) : null}
            <ul className="grid grid-cols-2 gap-3">
              {(performance ?? []).slice(1).map((metric, index) => (
                <li key={metric.label} className="flex flex-col justify-center rounded-xl border border-border bg-muted/35 px-5 py-4">
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{metric.label}<MetricHelp label={metric.label} align={index % 2 ? "end" : "start"} /></span>
                  <span className="mt-1 text-2xl font-bold tabular-nums text-foreground">{metric.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {dataset ? (
          <section className="grid gap-8 rounded-2xl border border-primary/15 bg-primary/[0.04] p-6 md:p-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Database aria-hidden className="size-5" /></span>
                <h2 className="text-2xl font-bold tracking-tight">어떤 데이터로 배웠나요?</h2>
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{dataset.name}</p>
                <DatasetNameSub dataset={dataset} />
              </div>
              <div className="flex flex-wrap gap-2 text-sm font-medium">
                <span className="rounded-full bg-card px-3 py-1 text-primary">{samplesText(dataset.totalSamples)}</span>
                <span className="rounded-full bg-card px-3 py-1 text-primary">{dataset.dataType} 데이터</span>
                {labels !== null ? <span className="rounded-full bg-card px-3 py-1 text-primary">라벨 {labels}가지</span> : null}
              </div>
              <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">
                우리 현장 데이터가 이 학습 데이터와 비슷할수록 결과가 잘 맞을 가능성이 높습니다.
              </p>
              <Link
                href={`/datasets/${dataset.id}`}
                className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline"
              >
                학습 데이터 자세히 보기 <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <Link
              href={`/pairs/${model.id}--${dataset.id}`}
              className="flex items-center gap-5 rounded-2xl border border-primary/15 bg-card p-5 hover:shadow-md"
            >
              {datasetImage ? <Image src={datasetImage} alt="" width={140} height={105} className="aspect-[4/3] w-32 rounded-lg object-cover" /> : null}
              <div className="flex flex-col gap-2">
                <span className="text-lg font-semibold">{dataset.name}</span>
                <span className="text-[15px] text-muted-foreground">이 모델과 연결된 학습 데이터셋</span>
                <span className="flex flex-wrap gap-1.5">
                  {classes.map((c) => (
                    <span key={c.label} className="rounded-md bg-muted px-2 py-0.5 text-sm">
                      {c.label}
                    </span>
                  ))}
                </span>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">Asset Pair에서 관계 보기 <ArrowRight aria-hidden className="size-4" /></span>
              </div>
            </Link>
          </section>
        ) : null}

        <details className="group rounded-2xl border border-border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 marker:content-none">
            <span className="flex flex-col gap-1">
              <span className="text-lg font-bold">이렇게 동작해요</span>
              <span className="text-sm text-muted-foreground">입력 → AI 처리 → 결과를 순서대로 살펴보기</span>
            </span>
            <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <ol className="grid gap-9 border-t border-border px-6 py-6 md:grid-cols-3 md:gap-8">
            <li className="relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">1</span>
                <span className="text-sm font-semibold text-primary">넣는 것</span>
              </div>
              <p className="text-xl font-semibold">{uc.inputKind}</p>
              <p className="text-[15px] leading-relaxed text-muted-foreground">{model.input}</p>
              {dataset?.columns.map((c) => (
                <p key={c.name} className="text-sm text-muted-foreground">
                  {c.label}
                  {c.required ? " (필수)" : ""} — {c.description}
                </p>
              ))}
              <span aria-hidden className="absolute -bottom-7 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border border-primary/20 bg-card text-primary md:-right-7 md:top-1/2 md:bottom-auto md:left-auto md:z-10 md:-translate-y-1/2 md:translate-x-0">
                <ArrowRight className="size-4 rotate-90 md:rotate-0" />
              </span>
            </li>
            <li className="relative flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-6 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">2</span>
                <span className="text-sm font-semibold text-primary">AI가 하는 일</span>
              </div>
              <p className="text-xl font-semibold">{uc.problem}</p>
              <p className="text-[15px] leading-relaxed text-muted-foreground">{`"${uc.question}"`}에 답하도록 학습됐어요.</p>
              <span aria-hidden className="absolute -bottom-7 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border border-primary/20 bg-card text-primary md:-right-7 md:top-1/2 md:bottom-auto md:left-auto md:z-10 md:-translate-y-1/2 md:translate-x-0">
                <ArrowRight className="size-4 rotate-90 md:rotate-0" />
              </span>
            </li>
            <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">3</span>
                <span className="text-sm font-semibold text-primary">받는 것</span>
              </div>
              <p className="text-xl font-semibold">{uc.outputKind}</p>
              <ul className="flex flex-wrap gap-2">
                {model.outputItems.map((o) => (
                  <li key={o} className="rounded-md bg-muted px-2.5 py-1 text-sm font-medium">
                    {o}
                  </li>
                ))}
              </ul>
            </li>
          </ol>
        </details>

        <TechDetails title="기술 정보" hint="프레임워크, 입출력 형식, 학습 설정, 버전 기록, AAS 메타데이터">
          <div className="flex flex-col gap-8">
            <KeyValues
              items={[
                { label: "프레임워크", value: frameworkWord(model.framework) },
                { label: "버전", value: model.version },
                { label: "구조", value: model.architecture },
                { label: "언어", value: model.programLanguage },
                { label: "모델 파일", value: model.modelFileExtension },
                { label: "저장 위치", value: model.storagePath },
                { label: "결과 형식", value: model.outputFormat },
                { label: "실행 환경", value: model.supportedEnv.join(", ") },
              ]}
            />
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <h3 className="text-[15px] font-semibold">입력 텐서</h3>
                {model.inputs.map((i) => (
                  <p key={i.name} className="font-mono text-sm">
                    {i.name} · {i.type} {i.shape} <span className="font-sans text-muted-foreground">— {i.description}</span>
                  </p>
                ))}
                <h3 className="mt-3 text-[15px] font-semibold">출력 텐서</h3>
                {model.outputs.map((o) => (
                  <p key={o.name} className="font-mono text-sm">
                    {o.name} · {o.type} {o.shape} <span className="font-sans text-muted-foreground">— {o.description}</span>
                  </p>
                ))}
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-[15px] font-semibold">학습 설정</h3>
                <KeyValues items={model.hyperparameters} mono />
              </div>
            </div>
            {files ? (
              <div className="flex flex-col gap-2">
                <h3 className="text-[15px] font-semibold">저장된 파일</h3>
                <StoredFiles files={files} />
              </div>
            ) : null}
            {registeredVersion !== null ? <AttachmentList versionId={registeredVersion} /> : null}
            <div className="flex flex-col gap-2">
              <h3 className="text-[15px] font-semibold">버전 기록</h3>
              <ul className="flex flex-col gap-2">
                {model.versions.map((v) => (
                  <li key={v.version} className="flex flex-wrap gap-x-3 text-[15px]">
                    <span className="font-mono font-medium">{v.version}</span>
                    <span className="text-muted-foreground">{v.date}</span>
                    <span>{v.changes}</span>
                    {v.framework ? <span className="text-muted-foreground">프레임워크: {frameworkWord(v.framework)}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
            <Link href={`/models/${model.id}/aas/edit`} className="self-start text-[15px] font-medium text-primary hover:underline">
              AAS 메타데이터 보기·편집
            </Link>
          </div>
        </TechDetails>

        {related.length ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-bold">비슷한 문제를 푸는 다른 AI</h2>
            <ul className="grid gap-4 md:grid-cols-3">
              {related.map((r) => (
                <li key={r.id}>
                  <Link href={`/models/${r.id}`} className="flex items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-border hover:shadow-md">
                    {imageSrc(r.image) ? <Image src={r.image} alt="" width={64} height={64} className="size-14 rounded-lg object-cover" /> : null}
                    <span className="flex flex-col">
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-sm text-muted-foreground">{useCaseOf(r.task).problem}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {notReadyReason ? (
          <NextAction
            title="이 AI는 아직 추론할 수 없어요"
            description={notReadyReason}
            primary={{ href: "/models", label: "다른 AI 찾아보기" }}
            secondary={{ href: `/training?model=${model.id}`, label: "우리 데이터로 추가 학습" }}
          />
        ) : (
          <NextAction
            title={photo ? "사진 한 장으로 이 AI를 직접 해보세요" : "이 AI를 직접 해보세요"}
            description={photo ? "예시 사진이나 내 사진을 넣으면 AI가 어떤 결과를 주는지 바로 볼 수 있어요." : "데이터를 넣으면 AI가 어떤 결과를 주는지 볼 수 있어요."}
            primary={{ href: `/models/${model.id}/deploy`, label: "추론 해보기" }}
            secondary={{ href: `/training?model=${model.id}`, label: "우리 데이터로 추가 학습" }}
          />
        )}
      </div>
    </div>
  )
}
