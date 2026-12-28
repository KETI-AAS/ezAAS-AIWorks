"use client"

import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"

import {
  ArrowRight,
  Download,
  HardDrive,
} from "lucide-react"

import { DetailHeader } from "@/components/registry-engine/registry/detail-header"
import { InfoRow, StatTile } from "@/components/registry-engine/registry/stat-tile"
import { SectionTitle, TEXT } from "@/components/registry-engine/registry/detail-text"
import { TaskBadge } from "@/components/registry-engine/registry/task-badge"
import { taskLabel } from "@/lib/works/plain"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StorageFiles } from "@/components/registry-engine/storage/storage-files"
import type { Dataset, Model } from "@/lib/registry-data"
import { annotationFileText } from "@/lib/registry/annotation-file-text"
import { datasetLabelNames } from "@/lib/registry/dataset-labels"
import { cn } from "@/lib/utils"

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
  const classCounts = dataset.labelCounts ?? dataset.distribution
  const maxClassCount = Math.max(1, ...classCounts.map(({ value }) => value))
  // 전체 라벨: 입력 열 + 목표 변수(열 정보가 없으면 클래스 이름)
  const labelNames = datasetLabelNames(dataset, labelClasses)
  const composition = [
    { label: "데이터 종류", value: dataset.dataType },
    { label: "라벨 여부", value: labeled === null ? NONE : labeled ? "라벨 있음" : "라벨 없음" },
    { label: "라벨 유형", value: dataset.labelType === dataset.target ? NONE : dataset.labelType },
    { label: "대상 라벨", value: labelNames.join(", ") || NONE },
    { label: "데이터 카테고리", value: dataset.dataCategory ?? NONE },
    { label: "주석 파일", value: annotationFileText(dataset.annotation) },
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
        actions={
          <Dialog>
            <DialogTrigger render={<Button size="lg" />}>
              <Download data-icon="inline-start" />
              내려받기
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle>데이터셋 내려받기</DialogTitle>
                <DialogDescription>내려받을 파일을 선택하세요.</DialogDescription>
              </DialogHeader>
              <StorageFiles sources={versionIds.map((id) => ({ refTable: "dataset_version", refId: id }))} description="데이터셋 버전에 연결된 파일입니다." />
            </DialogContent>
          </Dialog>
        }
      />

      <Tabs defaultValue="overview" className="gap-6">
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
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
            <StatTile label="모델 역할" value={taskLabel(dataset.task)} />
            <StatTile
              label="라벨 수"
              value={labeled === false ? 0 : labelNames.length || NONE}
              suffix={labeled === false || labelNames.length > 0 ? "개" : undefined}
              hint={dataset.target && dataset.featureColumns?.length ? `입력 ${dataset.featureColumns.length}개 + 목표 변수 1개` : undefined}
            />
            <StatTile label="파일 형식" value={dataset.storage.fileType} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><SectionTitle>구성 및 라벨</SectionTitle></CardHeader>
              <CardContent>
                <DetailFields fields={composition} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader><SectionTitle>학습 데이터 분할</SectionTitle></CardHeader>
              <CardContent className="flex flex-col gap-4">
                {hasSplit ? (
                  <div className="flex flex-wrap items-center gap-5">
                    <div
                      aria-hidden
                      className="grid size-32 shrink-0 place-items-center rounded-full"
                      style={{ background: `conic-gradient(var(--chart-1) ${train}%, var(--chart-2) ${train}% ${train + validation}%, var(--chart-4) ${train + validation}%)` }}
                    >
                      <div className="grid size-20 content-center rounded-full bg-card text-center">
                        <span className={TEXT.key}>전체</span>
                        <strong className={TEXT.value}>{dataset.totalSamples}{dataset.totalSamples === NONE ? "" : "건"}</strong>
                      </div>
                    </div>
                    <dl className="min-w-28 flex-1 divide-y divide-border">
                      {split.map(({ label, ratio, color }, index) => (
                        <div key={label} className="flex justify-between gap-2 py-2">
                          <dt className={cn("flex items-center gap-2", TEXT.key)}>
                            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
                            {label} {ratio}%
                          </dt>
                          <dd className={TEXT.value}>{splitSizes ? `${fmt(splitSizes[index])}건` : NONE}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : (
                  <p className={TEXT.note}>학습·검증·평가 분할 정보가 등록되지 않았습니다.</p>
                )}
                <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-4">
                  <div className="flex items-baseline gap-2"><dt className={TEXT.key}>합성 데이터</dt><dd className={TEXT.value}>{dataset.syntheticNote ? (dataset.synthetic ? "포함" : "미포함") : NONE}</dd></div>
                  <div className="flex items-baseline gap-2"><dt className={TEXT.key}>수집 방법</dt><dd className={TEXT.value}>{dataset.traceability.dataCollector}</dd></div>
                </dl>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-8 pt-3 lg:grid-cols-[1.2fr_1fr]">
            <section className="flex min-w-0 flex-col gap-4">
              <h3 className="text-xl font-bold">무엇이 담겨 있나요?</h3>
              {classCounts.length > 0 ? (
                <ul className="flex flex-col gap-3">
                  {classCounts.map(({ label, value }) => (
                    <li key={label}>
                      <div className="mb-1.5 flex justify-between gap-3">
                        <span className={TEXT.key}>{label}</span>
                        <span className={cn("tabular-nums", TEXT.value)}>{fmt(value)}건</span>
                      </div>
                      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${value / maxClassCount * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={TEXT.note}>라벨별 건수가 등록되지 않았습니다.</p>
              )}
              {labelClasses.length === 0 && (
                <dl>
                  {dataset.target && <InfoRow label="목표 변수" value={dataset.target} />}
                  {dataset.featureColumns?.length ? <InfoRow label="입력 열" value={dataset.featureColumns.join(", ")} /> : null}
                </dl>
              )}
            </section>

            <section className="flex min-w-0 flex-col gap-4">
              <h3 className="text-xl font-bold">이 데이터로 배운 AI</h3>
              {linkedModels.length === 0 && <p className={TEXT.note}>연결된 모델이 없습니다.</p>}
              {linkedModels.map((model) => <DatasetModelLink key={model.id} model={model} />)}
              {dataset.featureColumns?.length || dataset.target ? (
                <div className="rounded-xl bg-primary/5 p-4">
                  <h4 className="mb-2 text-sm font-semibold text-primary">내 데이터를 비슷하게 준비하려면</h4>
                  <p className={TEXT.body}>
                    {dataset.featureColumns?.length ? <>입력 열은 {dataset.featureColumns.join(", ")}입니다. </> : null}
                    {dataset.target ? <>목표 열은 {dataset.target}입니다. </> : null}
                    {dataset.storage.fileType !== NONE ? <>{dataset.storage.fileType} 형식으로 준비하세요.</> : null}
                  </p>
                </div>
              ) : null}
            </section>
          </div>
        </TabsContent>

        <TabsContent value="source">
          <DatasetInfoCard title="데이터 출처">
            <InfoGroup title="담당자 정보">
              <InfoRow label="조직" value={dataset.traceability.contactOrg} />
              <InfoRow label="부서" value={dataset.traceability.department} />
              <InfoRow label="담당자" value={dataset.traceability.contactPerson} />
              <InfoRow label="이메일" value={dataset.traceability.email === NONE ? NONE : (
                <a href={`mailto:${dataset.traceability.email}`} className="text-primary underline-offset-4 hover:underline">
                  {dataset.traceability.email}
                </a>
              )} />
            </InfoGroup>
            <InfoGroup title="데이터 수집 정보">
              <InfoRow label="수집 장치" value={dataset.traceability.dataCollector} />
              <InfoRow label="수집 환경" value={dataset.traceability.environmentConditions} />
              <InfoRow label="추가 정보" value={dataset.traceability.additionalInfo} />
            </InfoGroup>
          </DatasetInfoCard>
        </TabsContent>

        <TabsContent value="links">
          <DatasetInfoCard title="연계 정보">
            <InfoGroup title="학습 데이터">
              <InfoRow label="데이터셋" value={dataset.name} />
              <InfoRow label="연결된 모델" value={`${linkedModels.length}개`} />
            </InfoGroup>
            <InfoGroup title="이 데이터로 배운 AI">
              {linkedModels.map((model) => (
                <InfoRow key={model.id} label={model.task} value={
                  <Link href={`/models/${model.id}`} className="inline-flex items-center gap-2 break-all text-primary hover:underline">
                    {model.name}
                    <ArrowRight aria-hidden className="size-4 shrink-0" />
                  </Link>
                } />
              ))}
              {linkedModels.length === 0 && <p className={cn("py-3", TEXT.note)}>연결된 모델이 없습니다.</p>}
            </InfoGroup>
          </DatasetInfoCard>
        </TabsContent>

        <TabsContent value="versions">
          <DatasetInfoCard title="버전 히스토리">
            <InfoGroup title="버전 요약">
              <InfoRow label="최신 버전" value={dataset.versions[0]?.version ?? NONE} />
              <InfoRow label="등록된 버전" value={`${dataset.versions.length}개`} />
            </InfoGroup>
            <InfoGroup title="변경 기록">
              {dataset.versions.map((entry) => (
                <InfoRow key={entry.version} label={entry.version} value={
                  <span className="flex flex-col gap-1">
                    <span>{entry.changes}</span>
                    <span className={TEXT.key}>
                      {entry.date} · 작성자 {entry.author}
                    </span>
                  </span>
                } />
              ))}
              {dataset.versions.length === 0 && <p className={cn("py-3", TEXT.note)}>등록된 버전이 없습니다.</p>}
            </InfoGroup>
          </DatasetInfoCard>
        </TabsContent>

      </Tabs>

    </div>
  )
}


function DatasetInfoCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-4">
      <CardHeader>
        <h2 className="text-lg font-semibold">{title}</h2>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">{children}</CardContent>
    </Card>
  )
}

function InfoGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <SectionTitle className="mb-2">{title}</SectionTitle>
      <dl>{children}</dl>
    </section>
  )
}


function DetailFields({ fields }: { fields: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-5 sm:grid-cols-2">
      {fields.map(({ label, value }) => (
        <div key={label} className="min-w-0 border-s-2 border-primary/35 ps-3">
          <dt className={TEXT.key}>{label}</dt>
          <dd className={cn("mt-1 break-words", TEXT.value)}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function DatasetModelLink({ model }: { model: Model }) {
  return (
    <Link href={`/models/${model.id}`} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:border-primary/40">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
        <Image src={model.image || "/placeholder.svg"} alt="" fill sizes="56px" className="object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("break-words", TEXT.value)}>{model.name}</p>
        {(model.purpose || model.description) && <p className={TEXT.note}>{model.purpose || model.description}</p>}
      </div>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
