"use client"

import Image from "next/image"
import Link from "next/link"

import {
  ArrowRight,
  Building2,
  Camera,
  Download,
  Database,
  HardDrive,
  Info,
  Mail,
  MapPin,
  User,
  Workflow,
} from "lucide-react"

import { DetailHeader } from "@/components/registry-engine/registry/detail-header"
import { LinkedModelCard } from "@/components/registry-engine/registry/linked-model-card"
import { InfoRow, StatTile } from "@/components/registry-engine/registry/stat-tile"
import { TaskBadge } from "@/components/registry-engine/registry/task-badge"
import { VersionTimeline } from "@/components/registry-engine/registry/version-timeline"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StorageFiles } from "@/components/registry-engine/storage/storage-files"
import type { Dataset, Model } from "@/lib/registry-data"

const NONE = "—"

/** Parse a count string like "12,480" into a number. */
function toNumber(value: string) {
  const n = Number(value.replace(/[^0-9.]/g, ""))
  return Number.isFinite(n) ? n : 0
}

/** Format a number with thousands separators. */
function fmt(n: number) {
  return n.toLocaleString("ko-KR")
}

export function DatasetDetail({
  dataset,
  linkedModels,
  labelClasses,
  labeled,
  versionIds,
}: {
  dataset: Dataset
  linkedModels: Model[]
  labelClasses: string[]
  labeled: boolean | null
  versionIds: number[]
}) {
  const total = toNumber(dataset.totalSamples)
  const [train, validation, test] = dataset.splitRatio
  const split = [
    { label: "학습", ratio: train, color: "var(--chart-1)" },
    { label: "검증", ratio: validation, color: "var(--chart-2)" },
    { label: "평가", ratio: test, color: "var(--chart-4)" },
  ]
  const hasSplit = split.some(({ ratio }) => ratio > 0)
  const trainSize = Math.round((total * train) / 100)
  const validationSize = Math.round((total * validation) / 100)
  const splitSizes = dataset.splitSizes ?? (
    dataset.totalSamples === NONE ? null : [trainSize, validationSize, Math.max(0, total - trainSize - validationSize)]
  )
  const maxClassCount = Math.max(1, ...dataset.distribution.map(({ value }) => value))
  const composition = [
    { label: "데이터 종류", value: dataset.dataType },
    { label: "라벨 여부", value: labeled === null ? NONE : labeled ? "라벨 있음" : "라벨 없음" },
    { label: "라벨 유형", value: dataset.labelType === dataset.target ? NONE : dataset.labelType },
    { label: "대상 라벨", value: labelClasses.join(", ") || NONE },
  ]

  const triggerClass = "data-active:text-foreground after:bg-primary"

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        image={dataset.image}
        imageAlt={`${dataset.name} 미리보기`}
        title={dataset.name}
        version={dataset.version}
        versions={dataset.versions}
        parentBreadcrumb={{ label: "AI 학습 조합", href: "/pairs" }}
        breadcrumb={{ label: "AI 학습 데이터셋", href: "/datasets" }}
        tags={dataset.tags}
        badges={
          <>
            <TaskBadge task={dataset.task} />
            <Badge variant="secondary" className="gap-1">
              <HardDrive className="size-3.5" />
              {dataset.dataType}
            </Badge>
          </>
        }
        primaryAction={{ label: "내려받기 (준비 중)", icon: Download, disabled: true, disabledReason: "등록한 데이터셋 내려받기는 아직 연결 전입니다." }}
      />

      <Tabs defaultValue="overview" className="gap-6">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className={triggerClass}>
              데이터셋 한눈에 보기
            </TabsTrigger>
            <TabsTrigger value="source" className={triggerClass}>
              데이터 출처
            </TabsTrigger>
            <TabsTrigger value="links" className={triggerClass}>
              연계 정보
            </TabsTrigger>
            <TabsTrigger value="versions" className={triggerClass}>
              버전 히스토리
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="flex flex-col gap-6">
          <h2 className="text-2xl font-bold tracking-tight">데이터셋 한눈에 보기</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="전체 샘플" value={dataset.totalSamples} suffix={dataset.totalSamples === NONE ? undefined : "건"} />
            <StatTile label="적용 Task" value={dataset.task} />
            <StatTile label="라벨 수" value={labeled === false ? 0 : labelClasses.length || NONE} suffix={labeled === false || labelClasses.length > 0 ? "가지" : undefined} />
            <StatTile label="파일 형식" value={dataset.storage.fileType} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>구성 및 라벨</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid gap-5 sm:grid-cols-2">
                  {composition.map(({ label, value }) => (
                    <div key={label} className="min-w-0 border-s-2 border-primary/35 ps-3">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="mt-1 font-semibold break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>학습 데이터 분할</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-4">
                {hasSplit ? (
                  <div className="flex flex-wrap items-center gap-5">
                    <div
                      aria-hidden
                      className="grid size-32 shrink-0 place-items-center rounded-full"
                      style={{ background: `conic-gradient(var(--chart-1) ${train}%, var(--chart-2) ${train}% ${train + validation}%, var(--chart-4) ${train + validation}%)` }}
                    >
                      <div className="grid size-20 content-center rounded-full bg-card text-center text-xs">
                        <span className="text-muted-foreground">전체</span>
                        <strong>{dataset.totalSamples}{dataset.totalSamples === NONE ? "" : "건"}</strong>
                      </div>
                    </div>
                    <dl className="min-w-28 flex-1 divide-y divide-border">
                      {split.map(({ label, ratio, color }, index) => (
                        <div key={label} className="flex justify-between gap-2 py-2 text-sm">
                          <dt className="flex items-center gap-2 text-muted-foreground">
                            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
                            {label} {ratio}%
                          </dt>
                          <dd className="font-semibold">{splitSizes ? `${fmt(splitSizes[index])}건` : NONE}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">학습·검증·평가 분할 정보가 등록되지 않았습니다.</p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-4 text-sm text-muted-foreground">
                  <span>합성 데이터 <strong className="text-foreground">{dataset.syntheticNote ? (dataset.synthetic ? "포함" : "미포함") : NONE}</strong></span>
                  <span>수집 방법 <strong className="text-foreground">{dataset.traceability.dataCollector}</strong></span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-8 pt-3 lg:grid-cols-[1.2fr_1fr]">
            <section className="flex min-w-0 flex-col gap-4">
              <h3 className="text-xl font-bold">무엇이 담겨 있나요?</h3>
              {dataset.distribution.length > 0 ? (
                <ul className="flex flex-col gap-3">
                  {dataset.distribution.map(({ label, value }) => (
                    <li key={label}>
                      <div className="mb-1.5 flex justify-between gap-3 text-sm">
                        <span>{label}</span>
                        <span className="text-muted-foreground">{fmt(value)}건</span>
                      </div>
                      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${value / maxClassCount * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">라벨별 건수가 등록되지 않았습니다.</p>
              )}
              {labelClasses.length === 0 && (
                <dl className="text-sm">
                  {dataset.target && <InfoRow label="목표 변수" value={dataset.target} />}
                  {dataset.featureColumns?.length ? <InfoRow label="입력 열" value={dataset.featureColumns.join(", ")} /> : null}
                </dl>
              )}
            </section>

            <section className="flex min-w-0 flex-col gap-4">
              <h3 className="text-xl font-bold">이 데이터로 배운 AI</h3>
              {linkedModels.length === 0 && <p className="text-sm text-muted-foreground">연결된 모델이 없습니다.</p>}
              {linkedModels.map((model) => (
                <Link key={model.id} href={`/models/${model.id}`} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:border-primary/40">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                    <Image src={model.image || "/placeholder.svg"} alt="" fill sizes="56px" className="object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{model.name}</p>
                    {model.purpose && <p className="text-sm text-muted-foreground">{model.purpose}</p>}
                  </div>
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))}
              {dataset.featureColumns?.length || dataset.target ? (
                <div className="rounded-xl bg-primary/5 p-4 text-sm">
                  <h4 className="mb-2 font-semibold text-primary">내 데이터를 비슷하게 준비하려면</h4>
                  <p className="leading-relaxed">
                    {dataset.featureColumns?.length ? <>입력 열은 {dataset.featureColumns.join(", ")}입니다. </> : null}
                    {dataset.target ? <>목표 열은 {dataset.target}입니다. </> : null}
                    {dataset.storage.fileType !== NONE ? <>{dataset.storage.fileType} 형식으로 준비하세요.</> : null}
                  </p>
                </div>
              ) : null}
            </section>
          </div>
        </TabsContent>

        {/* 데이터 출처 — Data Source */}
        <TabsContent value="source" className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Contact Information */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="size-4 text-primary" />
                  담당자 정보
                </CardTitle>
              </CardHeader>
              <CardContent>
                <InfoRow
                  label="조직 (Organization)"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.contactOrg}
                    </span>
                  }
                />
                <InfoRow label="부서 (Department)" value={dataset.traceability.department} />
                <InfoRow
                  label="담당자 (Contact Person)"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <User className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.contactPerson}
                    </span>
                  }
                />
                <InfoRow
                  label="이메일 (Email)"
                  value={
                    dataset.traceability.email === NONE ? (
                      NONE
                    ) : (
                    <a
                      href={`mailto:${dataset.traceability.email}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs text-primary underline-offset-4 hover:underline"
                    >
                      <Mail className="size-3.5" />
                      {dataset.traceability.email}
                    </a>
                    )
                  }
                />
              </CardContent>
            </Card>

            {/* Data Collection */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Camera className="size-4 text-primary" />
                  데이터 수집 정보
                </CardTitle>
              </CardHeader>
              <CardContent>
                <InfoRow
                  label="수집 장치 (Data Collector)"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Camera className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.dataCollector}
                    </span>
                  }
                />
                <InfoRow
                  label="수집 환경 (Collection Environment)"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.environmentConditions}
                    </span>
                  }
                />
                <InfoRow
                  label="추가 정보 (Additional Information)"
                  value={
                    <span className="inline-flex items-start gap-1.5 text-pretty">
                      <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                      {dataset.traceability.additionalInfo}
                    </span>
                  }
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 연계 정보 — Linked Models + Traceability */}
        <TabsContent value="links" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Workflow className="size-4 text-primary" />이 데이터셋을 사용하는 AI 모델
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4">
                <Badge className="gap-1.5">
                  <Database className="size-3.5" />
                  {dataset.name}
                </Badge>
                <ArrowRight className="size-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">
                  {linkedModels.length}개 모델에 학습 데이터로 연계되어 있습니다
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {linkedModels.map((model) => (
                  <LinkedModelCard key={model.id} model={model} />
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 버전 히스토리 */}
        <TabsContent value="versions">
          <Card>
            <CardHeader>
              <CardTitle>버전 히스토리</CardTitle>
            </CardHeader>
            <CardContent>
              <VersionTimeline versions={dataset.versions} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 라이브: RustFS 에 저장된 데이터 파일 */}
      {versionIds && (
        <StorageFiles sources={versionIds.map((id) => ({ refTable: "dataset_version", refId: id }))} />
      )}
    </div>
  )
}
