"use client"

import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Building2,
  Camera,
  CircleCheck,
  CircleSlash,
  Cpu,
  Database,
  HardDrive,
  Info,
  ListChecks,
  Mail,
  MapPin,
  ScrollText,
  ShieldCheck,
  Tags,
  User,
  Workflow,
} from "lucide-react"

import { DatasetSummaryBlock } from "@/components/register/step2/dataset-summary-block"
import { AasActions } from "@/components/registry/aas-actions"
import { DetailHeader } from "@/components/registry/detail-header"
import { TRAIN_HREF, TrainLink } from "@/components/registry/next-actions"
import { DistributionChart } from "@/components/registry/distribution-chart"
import { LinkedModelCard } from "@/components/registry/linked-model-card"
import { InfoRow, StatTile } from "@/components/registry/stat-tile"
import { TaskBadge } from "@/components/registry/task-badge"
import { VersionTimeline } from "@/components/registry/version-timeline"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { buildDatasetAasEnv } from "@/lib/aas/mock-aas"
import { RegisteredCard } from "@/components/registry/detail-values"
import { taskWord } from "@/lib/register/code-words"
import type { DatasetSummary } from "@/lib/register/dataset-summary"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import type { Visibility } from "@/lib/register/model-card"
import { dataTypeText } from "@/lib/registry/detail-view"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { getModelsByDataset, getTaskThumbnail, type Dataset, type Model } from "@/lib/registry-data"
import { SHOW_INACTIVE_ACTIONS } from "@/lib/visibility"

/** Parse a count string like "12,480" into a number. */
function toNumber(value: string) {
  const n = Number(value.replace(/[^0-9.]/g, ""))
  return Number.isFinite(n) ? n : 0
}

/** Format a number with thousands separators. */
function fmt(n: number) {
  return n.toLocaleString("ko-KR")
}

function BoolBadge({ value, trueLabel, falseLabel }: { value: boolean; trueLabel: string; falseLabel: string }) {
  return value ? (
    <Badge className="gap-1">
      <CircleCheck className="size-3.5" />
      {trueLabel}
    </Badge>
  ) : (
    <Badge variant="outline" className="gap-1 text-muted-foreground">
      <CircleSlash className="size-3.5" />
      {falseLabel}
    </Badge>
  )
}

function registryBadge(status: Dataset["validation"]["registryStatus"]) {
  if (status === "검증 완료")
    return (
      <Badge className="gap-1">
        <BadgeCheck className="size-3.5" />
        {status}
      </Badge>
    )
  if (status === "검증 대기")
    return (
      <Badge variant="secondary" className="gap-1">
        <AlertTriangle className="size-3.5" />
        {status}
      </Badge>
    )
  return (
    <Badge variant="destructive" className="gap-1">
      <AlertTriangle className="size-3.5" />
      {status}
    </Badge>
  )
}

// 진짜 줄(DB)의 AAS: 짝에 저장된 AAS 의 데이터셋 쪽 환경 + AAS 판 이름. null 이면 짝 · AAS 가 없는 데이터셋.
export type RealDatasetAas = { env: AasEnvironment; versionLabel: string | null } | null

// linkedModels · aas: 진짜 줄(`regd-…`)일 때 부르는 쪽이 준다. aas 가 undefined 면 견본 줄이다.
export function DatasetDetail({
  dataset,
  linkedModels: linkedProp,
  aas,
  visibility = null,
  fileSummary,
}: {
  dataset: Dataset
  linkedModels?: Model[]
  aas?: RealDatasetAas
  // 등록 때 사람이 고른 공개 범위(표시만). 있으면 개요 · 키워드와 함께 「등록 때 적은 값」 카드로 보인다.
  visibility?: Visibility | null
  // 올린 데이터셋 파일에서 읽은 값(0234). AAS 값과 따로 보인다 — 어느 쪽이 맞는지 판정하지 않는다.
  fileSummary?: DatasetSummary
}) {
  const real = aas !== undefined
  const linkedModels = linkedProp ?? getModelsByDataset(dataset.id)

  const total = toNumber(dataset.totalSamples)
  const [trainPct, valPct, testPct] = dataset.splitRatio
  const trainSize = Math.round((total * trainPct) / 100)
  const valSize = Math.round((total * valPct) / 100)
  const testSize = total - trainSize - valSize
  // 진짜 줄에서 라벨 이름이 하나도 없으면 「0개」가 아니라 모르는 것이다(회귀 데이터셋 포함)
  const labelCount = real && dataset.classCount === 0 ? "—" : dataset.classCount
  const labelSuffix = labelCount === "—" ? undefined : "개"

  // 진짜 줄(DB)은 분할 비율 · 분포 · 품질 칸이 없다 — 0 으로 그리지 않고 「—」 · 「수치 없음」으로 둔다
  const splitLabel = real ? "—" : `${trainPct} : ${valPct} : ${testPct}`
  const sizeText = (n: number) => (real ? "—" : fmt(n))
  const totalText = real && total === 0 ? "—" : fmt(total)

  // 품질 칸이 비면(진짜 줄) 평균을 내지 않는다
  const metadataCompleteness = dataset.quality.length
    ? Math.round(dataset.quality.reduce((acc, q) => acc + q.value, 0) / dataset.quality.length)
    : null

  const triggerClass = "data-active:text-foreground after:bg-primary"

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        image={getTaskThumbnail(dataset.task)}
        imageAlt={`${dataset.name} 미리보기`}
        title={dataset.name}
        version={dataset.version}
        versions={dataset.versions}
        breadcrumb={{ label: "AI 데이터셋", href: "/datasets" }}
        tags={dataset.tags}
        badges={
          <>
            <TaskBadge task={dataset.task} />
            <Badge variant="secondary" className="gap-1">
              <HardDrive className="size-3.5" />
              {dataTypeText(dataset)}
            </Badge>
          </>
        }
        stats={[
          { label: "내려받기", value: real ? "—" : dataset.downloads.toLocaleString() },
          { label: "즐겨찾기", value: real ? "—" : dataset.stars.toLocaleString() },
        ]}
        // 내려받기는 아직 눌러도 아무 일이 없는 단추다 — 기능이 생기면 lib/visibility.ts 의 SHOW_INACTIVE_ACTIONS 로 다시 켠다
        primaryAction={SHOW_INACTIVE_ACTIONS ? { label: "내려받기", icon: Cpu } : undefined}
        actions={
          <>
          <TrainLink href={TRAIN_HREF} label="이 데이터로 학습" />
          {!real ? (
            <AasActions
              entityId={dataset.id}
              entityKind="dataset"
              title={dataset.name}
              versionMeta={dataset.versions}
              env={buildDatasetAasEnv(dataset)}
            />
          ) : aas ? (
            // AAS 는 짝 단위로 한 개 저장돼 있다 — 데이터셋 판 목록을 그대로 붙이지 않고 저장된 AAS 한 판만 보인다
            <AasActions
              entityId={dataset.id}
              entityKind="dataset"
              title={dataset.name}
              versionMeta={[{ version: aas.versionLabel ?? "—", date: "—", author: "—", changes: "짝에 저장된 AAS" }]}
              env={aas.env}
              editable={false}
            />
          ) : (
            <span className="text-sm text-muted-foreground" data-testid="aas-missing">AAS 없음 — 이 데이터셋은 짝 · AAS 가 등록되지 않았습니다</span>
          )}
          </>
        }
      />

      <Tabs defaultValue="overview" className="gap-6">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className={triggerClass}>
              개요
            </TabsTrigger>
            <TabsTrigger value="source" className={triggerClass}>
              출처
            </TabsTrigger>
            <TabsTrigger value="quality" className={triggerClass}>
              데이터 품질
            </TabsTrigger>
            <TabsTrigger value="links" className={triggerClass}>
              연결된 모델
            </TabsTrigger>
            <TabsTrigger value="versions" className={triggerClass}>
              버전 기록
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 개요 — Training Dataset Summary */}
        <TabsContent value="overview" className="flex flex-col gap-6">
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
            <StatTile label="작업 종류" value={taskWord(dataset.task)} accent />
            <StatTile label="라벨 수" value={labelCount} suffix={labelSuffix} />
            <StatTile label="전체 건수" value={dataset.totalSamples} />
            <StatTile label="학습/검증/시험" value={splitLabel} />
            <StatTile label="저장 위치" value={dataset.storage.type} />
            <StatTile label="파일 형식" value={dataset.storage.fileType} />
          </div>

          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex h-full flex-col gap-6">
              {/* Basic Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ScrollText className="size-4 text-primary" />
                    기본 정보
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {visibility ? (
                    <RegisteredCard summary={dataset.description} keywords={dataset.tags} visibility={visibility} />
                  ) : (
                    <p className="leading-relaxed text-muted-foreground">{dataset.description}</p>
                  )}
                  <Separator />
                  <div>
                    <InfoRow
                      label="데이터셋 주소"
                      value={<span className="font-mono text-xs break-all">{dataset.storage.uri}</span>}
                    />
                    <InfoRow label="이름" value={dataset.name} />
                    <InfoRow label="버전" value={dataset.version} />
                    <InfoRow label="작업 종류" value={taskWord(dataset.task)} />
                    <InfoRow label="만든 날" value={dataset.createdAt} />
                    <InfoRow label="라이선스" value={dataset.license} />
                    <InfoRow
                      label="라벨 여부"
                      value={<BoolBadge value={dataset.labeled} trueLabel="있음" falseLabel="없음" />}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Storage Information */}
              <Card className="flex flex-1 flex-col">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <HardDrive className="size-4 text-primary" />
                    저장 정보
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <InfoRow label="저장 방식" value={dataset.storage.type} />
                  <InfoRow
                    label="저장 경로"
                    value={<span className="font-mono text-xs break-all">{dataset.storage.basePath}</span>}
                  />
                  <InfoRow label="파일 형식" value={dataset.storage.fileType} />
                </CardContent>
              </Card>
            </div>

            {/* Label Information */}
            <div className="flex h-full flex-col">
              <Card className="flex h-full flex-col">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Tags className="size-4 text-primary" />
                    라벨 정보
                  </CardTitle>
                </CardHeader>
                
                <CardContent className="flex flex-1 flex-col gap-4">
                  <div className="flex items-center justify-center py-2">
                    <div className="flex flex-1 items-center justify-center gap-3 px-4">
                      <Tags className="size-6 shrink-0 text-primary" />

                      <div className="text-center">
                        <p className="text-xl font-semibold tabular-nums">
                          {labelCount}
                          {labelSuffix && (
                            <span className="ml-1 text-sm font-normal text-muted-foreground">
                              {labelSuffix}
                            </span>
                          )}
                        </p>

                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                          라벨 수
                        </p>
                      </div>
                    </div>

                    <div className="h-14 w-px shrink-0 bg-border" />

                    <div className="flex flex-1 items-center justify-center gap-3 px-4">
                      <Database className="size-6 shrink-0 text-primary" />

                      <div className="text-center">
                        <p className="text-xl font-semibold tabular-nums">
                          {dataset.totalSamples}
                        </p>

                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                          전체 건수
                        </p>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  <div className="flex flex-1 flex-col gap-2">
                    <span className="text-xs font-medium text-muted-foreground">라벨별 분포</span>
                    {dataset.distribution.length ? (
                      <DistributionChart
                        data={dataset.distribution}
                        collapsibleLegend
                        collapsedLegendRows={4}
                        collapsedLegendHeight={160}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground" data-testid="no-distribution">
                        {real && dataset.classCount > 0 ? `라벨 ${dataset.classCount}개(분포 수치 없음)` : "수치 없음"}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Dataset Summary */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="size-4 text-primary" />
                데이터셋 요약
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {totalText === "—" && fileSummary?.rows != null ? (
                  <StatTile label="전체 건수(데이터셋 파일에서)" value={fmt(fileSummary.rows)} suffix="개" accent />
                ) : (
                  <StatTile label="전체 건수" value={totalText} suffix={totalText === "—" ? undefined : "개"} accent />
                )}
                <StatTile label="학습" value={sizeText(trainSize)} suffix={real ? undefined : "개"} />
                <StatTile label="검증" value={sizeText(valSize)} suffix={real ? undefined : "개"} />
                <StatTile label="시험" value={sizeText(testSize)} suffix={real ? undefined : "개"} />
                <StatTile label="나눈 비율" value={splitLabel} />
              </div>
              {fileSummary && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">{SOURCE_WORDS.datasetFile}</span>
                  <DatasetSummaryBlock summary={fileSummary} />
                </div>
              )}
              {/* Split ratio bar — 진짜 줄은 분할 칸이 없어 그리지 않는다 */}
              {!real && (
              <div className="flex flex-col gap-2">
                <div className="flex h-3 w-full overflow-hidden rounded-full">
                  <span className="bg-chart-1" style={{ width: `${trainPct}%` }} aria-hidden />
                  <span className="bg-chart-2" style={{ width: `${valPct}%` }} aria-hidden />
                  <span className="bg-chart-4" style={{ width: `${testPct}%` }} aria-hidden />
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-chart-1" /> 학습 {trainPct}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-chart-2" /> 검증 {valPct}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-chart-4" /> 시험 {testPct}%
                  </span>
                </div>
              </div>
              )}
            </CardContent>
          </Card>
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
                  label="조직"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.contactOrg}
                    </span>
                  }
                />
                <InfoRow label="부서" value={dataset.traceability.department} />
                <InfoRow
                  label="담당자"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <User className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.contactPerson}
                    </span>
                  }
                />
                <InfoRow
                  label="이메일"
                  value={
                    <a
                      href={`mailto:${dataset.traceability.email}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs text-primary underline-offset-4 hover:underline"
                    >
                      <Mail className="size-3.5" />
                      {dataset.traceability.email}
                    </a>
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
                  label="수집 장치"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Camera className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.dataCollector}
                    </span>
                  }
                />
                <InfoRow
                  label="수집 환경"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="size-3.5 text-muted-foreground" />
                      {dataset.traceability.environmentConditions}
                    </span>
                  }
                />
                <InfoRow
                  label="추가 정보"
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

        {/* 메타데이터 품질 — Metadata Quality */}
        <TabsContent value="quality" className="flex flex-col gap-6">
          {real ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ListChecks className="size-4 text-primary" />
                  데이터 품질 · 등록 검증
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm text-muted-foreground" data-testid="no-quality">
                  이 데이터셋의 품질 · 검증 결과가 아직 없습니다. 결과가 등록되면 여기에 표시됩니다.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" />
                AAS 항목 채움 정도
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">전체</span>
                  <span className="text-lg font-semibold tabular-nums text-primary">{metadataCompleteness}%</span>
                </div>
                <Progress value={metadataCompleteness} />
              </div>
              <Separator />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {dataset.quality.map((metric) => (
                  <div key={metric.label} className="flex flex-col gap-2 rounded-xl border border-border p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{metric.label}</span>
                      <span className="text-sm font-semibold tabular-nums text-primary">{metric.value}%</span>
                    </div>
                    <Progress value={metric.value} />
                    <p className="text-sm text-muted-foreground">{metric.description}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
            {/* Validation results */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ListChecks className="size-4 text-primary" />
                  등록 검증 결과
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-1">
                <InfoRow label="의미 ID 일치" value={
                  dataset.validation.semanticIdValid ? (
                    <Badge className="gap-1"><CircleCheck className="size-3.5" />일치</Badge>
                  ) : (
                    <Badge variant="destructive" className="gap-1"><CircleSlash className="size-3.5" />불일치</Badge>
                  )
                } />
                <InfoRow label="등록 검증 상태" value={registryBadge(dataset.validation.registryStatus)} />
                <InfoRow label="필수 항목 충족" value={
                  dataset.validation.missingFields.length === 0 ? (
                    <Badge className="gap-1"><CircleCheck className="size-3.5" />완료</Badge>
                  ) : (
                    <Badge variant="secondary" className="gap-1">
                      <AlertTriangle className="size-3.5" />
                      누락 {dataset.validation.missingFields.length}건
                    </Badge>
                  )
                } />
              </CardContent>
            </Card>

            {/* Missing fields */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-primary" />
                  누락된 필수 항목
                </CardTitle>
              </CardHeader>
              <CardContent>
                {dataset.validation.missingFields.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                    <CircleCheck className="size-4 text-primary" />
                    누락된 필수 항목이 없습니다.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {dataset.validation.missingFields.map((field) => (
                      <div
                        key={field}
                        className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm"
                      >
                        <AlertTriangle className="size-4 shrink-0 text-muted-foreground" />
                        <span className="font-mono text-xs">{field}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
                    </>
          )}
        </TabsContent>

        {/* 연계 정보 — Linked Models + Traceability */}
        <TabsContent value="links" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Workflow className="size-4 text-primary" />이 데이터셋을 사용하는 모델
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
                  {linkedModels.length}개 모델이 학습에 사용했습니다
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

        {/* 버전 기록 */}
        <TabsContent value="versions">
          <Card>
            <CardHeader>
              <CardTitle>버전 기록</CardTitle>
            </CardHeader>
            <CardContent>
              <VersionTimeline versions={dataset.versions} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
