import { ArrowRight } from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { DatasetNameSub } from "@/components/works/dataset-name"
import { StoredFiles } from "@/components/works/stored-files"
import { KeyValues, NextAction, StatusTag, TechDetails, type Tone } from "@/components/works/primitives"
import type { Dataset, DatasetPageData } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { imageSrc, labelCount, samplesText, splitView } from "@/lib/works/catalog-rules"
import { inferenceView } from "@/lib/works/inference-entry"
import { TASK_KO, useCaseOf } from "@/lib/works/plain"

const STATUS_TONE: Record<Dataset["validation"]["registryStatus"], Tone> = {
  "검증 완료": "success",
  "검증 대기": "progress",
  "검증 실패": "danger",
}

function DetailCard({ title, items }: { title: string; items: { label: string; value: string }[] }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 md:p-6">
      <h3 className="mb-5 text-lg font-bold text-foreground">{title}</h3>
      <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        {items.map((item) => (
          <div key={item.label} className="border-l-2 border-primary/35 pl-3">
            <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
            <dd className="mt-1 text-base font-semibold leading-snug text-foreground">{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function DatasetDetailView({ dataset, linkedModels, inference, files, fields }: DatasetPageData) {
  const classes = dataset.distribution.filter((c) => c.value > 0)
  const max = Math.max(...classes.map((c) => c.value), 1)
  // 「다음 할 일」 은 추론할 수 있는 모델이 있으면 그것부터.
  const firstModel = linkedModels.find((m) => inferenceView(inference[m.id])?.ready !== false) ?? linkedModels[0]
  const notReadyReason = firstModel ? inferenceView(inference[firstModel.id])?.reason : null
  const { ratio, sizes } = splitView(dataset)
  const labels = labelCount(dataset)
  const image = imageSrc(dataset.image)
  const unit = dataset.dataType === "이미지" ? "장" : "건"
  const countText = (index: number) => (sizes ? `${sizes[index].toLocaleString("ko-KR")}${unit}` : undefined)

  return (
    <div className="flex flex-col">
      <section className="border-b border-border bg-card">
        <div className={cn("mx-auto grid max-w-[1400px] gap-10 px-4 py-10 md:px-8 lg:py-14", image && "lg:grid-cols-[1.1fr_1fr]")}>
          <div className="flex flex-col gap-5">
            <nav aria-label="위치" className="text-sm text-muted-foreground">
              <Link href="/datasets" className="hover:underline">
                학습 데이터
              </Link>
            </nav>
            <p className="text-[15px] font-medium text-primary">
              {dataset.dataType} 데이터 · {TASK_KO[dataset.task]} AI 학습용
            </p>
            <div>
              <h1 className="text-4xl font-bold tracking-tight text-balance md:text-5xl">{dataset.name}</h1>
              <DatasetNameSub dataset={dataset} />
            </div>
            <p className="text-xl leading-relaxed text-pretty">{dataset.description}</p>
            <div className="flex flex-wrap gap-3">
              {fields.status ? (
                <StatusTag tone={STATUS_TONE[dataset.validation.registryStatus]} size="lg">
                  {dataset.validation.registryStatus}
                </StatusTag>
              ) : null}
              <span className="self-center text-[15px] text-muted-foreground">
                {samplesText(dataset.totalSamples)}{labels !== null ? ` · 결함 종류 ${labels}가지` : ""} · {dataset.traceability.dataCollector}
              </span>
            </div>
          </div>
          {image ? (
            <div className="relative overflow-hidden rounded-2xl border border-border bg-muted">
              <Image src={image} alt={`${dataset.name} 예시 이미지`} width={1000} height={700} className="aspect-[3/2] w-full object-cover" />
            </div>
          ) : null}
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-[1400px] gap-12 px-4 py-12 md:px-8 lg:grid-cols-[1.2fr_1fr]">
        <section className="lg:col-span-2">
          <h2 className="mb-5 text-2xl font-bold tracking-tight">데이터셋 한눈에 보기</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "전체 샘플", value: samplesText(dataset.totalSamples) },
              { label: "적용 Task", value: dataset.task },
              ...(labels !== null ? [{ label: "라벨 수", value: `${labels}가지` }] : []),
              { label: "파일 형식", value: dataset.storage.fileType },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-border bg-card p-5">
                <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                <p className="mt-2 text-xl font-bold text-foreground">{item.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <DetailCard title="구성 및 라벨" items={[
                { label: "데이터 종류", value: dataset.dataType },
                { label: "라벨 여부", value: dataset.labeled ? "라벨 있음" : "라벨 없음" },
                { label: "라벨 유형", value: dataset.labelType },
                { label: "대상 라벨", value: classes.map((item) => item.label).join(", ") || "미기재" },
              ]} />
            {ratio || sizes ? (
            <section className="rounded-xl border border-border bg-card p-5 md:p-6">
              <h3 className="mb-5 text-lg font-bold text-foreground">학습 데이터 분할</h3>
              <div className="flex flex-col items-center gap-6 sm:flex-row">
                {ratio ? (
                <div
                  role="img"
                  aria-label={`학습 ${ratio[0]}%, 검증 ${ratio[1]}%, 평가 ${ratio[2]}%`}
                  className="relative size-36 shrink-0 rounded-full"
                  style={{ background: `conic-gradient(var(--chart-1) 0% ${ratio[0]}%, var(--chart-2) ${ratio[0]}% ${ratio[0] + ratio[1]}%, var(--chart-3) ${ratio[0] + ratio[1]}% 100%)` }}
                >
                  <div className="absolute inset-7 flex flex-col items-center justify-center rounded-full bg-card text-center">
                    <span className="text-xs text-muted-foreground">전체</span>
                    <span className="text-sm font-bold text-foreground">{sizes ? `${dataset.totalSamples}${unit}` : dataset.totalSamples}</span>
                  </div>
                </div>
                ) : null}
                <dl className="grid w-full gap-3">
                  {[
                    { label: "학습", value: countText(0), color: "bg-chart-1" },
                    { label: "검증", value: countText(1), color: "bg-chart-2" },
                    { label: "평가", value: countText(2), color: "bg-chart-3" },
                  ].map((part, index) => (
                    <div key={part.label} className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0">
                      <dt className="flex items-center gap-2 text-sm text-muted-foreground"><span className={`size-2.5 rounded-full ${part.color}`} />{part.label}{ratio ? ` ${ratio[index]}%` : ""}</dt>
                      <dd className="font-semibold tabular-nums text-foreground">{part.value || "미기재"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
                합성 데이터 <strong className="font-semibold text-foreground">{dataset.synthetic ? "포함" : "미포함"}</strong>
                <span className="mx-2">·</span>
                수집 방법 <strong className="font-semibold text-foreground">{dataset.traceability.dataCollector}</strong>
              </p>
            </section>
            ) : null}
          </div>
        </section>

        {classes.length || ratio ? (
        <section className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold tracking-tight">무엇이 담겨 있나요?</h2>
          <ul className="flex flex-col gap-3">
            {classes.map((c) => (
              <li key={c.label} className="flex flex-col gap-1.5">
                <span className="flex justify-between text-[15px]">
                  <span className="font-medium">{c.label}</span>
                  <span className="tabular-nums text-muted-foreground">{c.value.toLocaleString()}건</span>
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${(c.value / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
          {ratio ? (
            <p className="text-sm text-muted-foreground">
              학습 {ratio[0]}% · 검증 {ratio[1]}% · 평가 {ratio[2]}%로 나눠 사용했어요.
            </p>
          ) : null}
        </section>
        ) : null}

        <section className="flex flex-col gap-5">
          <h2 className="text-2xl font-bold tracking-tight">이 데이터로 배운 AI</h2>
          {linkedModels.length ? (
            <ul className="flex flex-col gap-3">
              {linkedModels.map((m) => (
                <li key={m.id}>
                  <Link href={`/models/${m.id}`} className="flex items-center gap-4 rounded-xl bg-card p-4 ring-1 ring-border hover:shadow-md">
                    {imageSrc(m.image) ? <Image src={m.image} alt="" width={64} height={64} className="size-14 rounded-lg object-cover" /> : null}
                    <span className="flex flex-1 flex-col">
                      <span className="text-lg font-semibold">{m.name}</span>
                      <span className="text-sm text-muted-foreground">{useCaseOf(m.task).problem}</span>
                    </span>
                    <ArrowRight aria-hidden className="size-5 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-6 text-[15px] text-muted-foreground">
              아직 이 데이터로 학습한 AI가 없어요.
            </p>
          )}
          {dataset.directoryStructure.length ? (
          <div className="flex flex-col gap-2 rounded-xl bg-secondary p-5">
            <h3 className="text-[15px] font-semibold text-primary">내 데이터를 비슷하게 준비하려면</h3>
            <p className="text-[15px] leading-relaxed">
              폴더를 <span className="font-mono text-sm">{dataset.directoryStructure.join(" ")}</span>처럼 나누고, 라벨은{" "}
              {dataset.storage.annotationFormat} 형식으로 담아 .zip으로 묶어 주세요.
            </p>
          </div>
          ) : null}
        </section>

        <TechDetails title="기술 정보" hint="저장 위치, 라이선스, 수집 정보, 전처리, 버전 기록" className="lg:col-span-2">
          <div className="flex flex-col gap-6">
            <KeyValues
              items={[
                { label: "버전", value: dataset.version },
                { label: "라이선스", value: dataset.license },
                { label: "라벨 유형", value: dataset.labelType },
                { label: "파일 형식", value: `${dataset.storage.fileType} · ${dataset.storage.annotationFormat}` },
                { label: "저장 위치", value: dataset.storage.uri },
                { label: "담당", value: `${dataset.traceability.department} · ${dataset.traceability.contactPerson}` },
                { label: "수집 환경", value: dataset.traceability.environmentConditions },
                { label: "수집 조건·비고", value: dataset.traceability.additionalInfo },
                { label: "합성 데이터", value: dataset.synthetic ? "포함" : "미포함" },
                { label: "전처리", value: dataset.preprocessing.join(", ") },
              ]}
            />
            <ul className="flex flex-col gap-2">
              {dataset.versions.map((v) => (
                <li key={v.version} className="flex flex-wrap gap-x-3 text-[15px]">
                  <span className="font-mono font-medium">{v.version}</span>
                  <span className="text-muted-foreground">{v.date}</span>
                  <span>{v.changes}</span>
                </li>
              ))}
            </ul>
            <Link href={`/datasets/${dataset.id}/aas/edit`} className="self-start text-[15px] font-medium text-primary hover:underline">
              AAS 메타데이터 보기·편집
            </Link>
          </div>
        {files ? (
            <div className="flex flex-col gap-2 pt-6">
              <h3 className="text-[15px] font-semibold">저장된 파일</h3>
              <StoredFiles files={files} />
            </div>
          ) : null}
        </TechDetails>

        {firstModel && notReadyReason ? (
          <NextAction
            className="lg:col-span-2"
            title={`${firstModel.name}는 아직 추론할 수 없어요`}
            description={notReadyReason}
            primary={{ href: `/models/${firstModel.id}`, label: "모델 상세 보기" }}
            secondary={{ href: `/training?model=${firstModel.id}`, label: "내 데이터로 추가 학습" }}
          />
        ) : firstModel ? (
          <NextAction
            className="lg:col-span-2"
            title={`${firstModel.name}를 직접 해보세요`}
            description={dataset.dataType === "이미지" ? "이 데이터로 배운 AI에 사진 한 장을 넣고 결과를 확인할 수 있어요." : "이 데이터로 배운 AI에 데이터를 넣고 결과를 확인할 수 있어요."}
            primary={{ href: `/models/${firstModel.id}/deploy`, label: "추론 해보기" }}
            secondary={{ href: `/training?model=${firstModel.id}`, label: "내 데이터로 추가 학습" }}
          />
        ) : null}
      </div>
    </div>
  )
}
