"use client"

import {
  ArrowRight,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  HelpCircle,
  Rocket,
  Sparkles,
  Target,
  Timer,
  Zap,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"

import { AnnotationFileRow } from "@/components/dataset/annotation-file"
import { ModelFiles } from "@/components/model/model-files"
import { AasActions } from "@/components/registry/aas-actions"
import { DetailHeader } from "@/components/registry/detail-header"
import { AncestryLine } from "@/components/registry/ancestry-line"
import { LineageLine } from "@/components/registry/lineage-line"
import { AasInputNotes, EngineInputTable, engineOutputRows, FrameworkSource, MetricsSource, OUTPUT_SIZE_NOTE, OutputTable } from "@/components/registry/detail-values"
import { TrainLink, trainLinkFor } from "@/components/registry/next-actions"
import { SourceBadge } from "@/components/registry/source-badge"
import { InfoRow, StatTile } from "@/components/registry/stat-tile"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { readinessLabel } from "@/lib/inference/readiness-label"
import { taskWord } from "@/lib/register/code-words"
import { VISIBILITY_WORDS } from "@/lib/register/model-card"
import { versionFilesAt } from "@/lib/registry/catalog-adapter"
import { datasetEntryId } from "@/lib/registry/catalog-ids"
import { pairDatasetValues } from "@/lib/registry/dataset-facts"
import type { CatalogPairDetail } from "@/lib/registry/catalog-types"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { dataTypeText, performanceRows, type EngineIo, type SupportedFramework } from "@/lib/registry/detail-view"
import { deployEntryHref, modelHref, representativeVersionId } from "@/lib/registry/model-links"
import { getTaskThumbnail, NO_METRIC, type AssetPair } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

// 진짜 짝(DB)의 상세. 칸 자리는 9월 짝 상세(pair-detail.tsx)와 같고 값은 등록소 · AI 엔진에 있는 것만 보인다. 데이터에 값이 없는 칸은 「—」,
// 공개 범위 · 출력 형태는 값이 있을 때만 줄을 그리고, 성능은 잰 지표만 보인다(하나도 없으면 한 줄 · 0233).
// (9월 몸통의 학습 설정 · 설명문은 모델 이름 길이로 지어낸 값이라 진짜 줄에는 쓰지 않는다.)
export type CatalogPairView = {
  pair: AssetPair
  detail: CatalogPairDetail
  aas: { env: AasEnvironment; versionLabel: string | null } | null
  io: EngineIo
  framework: SupportedFramework
  /** 엔진에 요청하는 사용자 번호(웹 서버 설정) — 학습 기록 링크를 낼지 가른다. */
  viewerId: number | null
}

const dash = (v: string | null | undefined): string => v || "—"
// 짝 상세의 입력 · 출력 표는 다섯 줄이 넘으면 접는다(0233). 다른 화면의 기본은 long-list 의 20줄
const TABLE_FOLD_OVER = 5
const NO_TRAIN_RESULT = "학습 결과 없음"

export function CatalogPairDetailView({ view }: { view: CatalogPairView }) {
  const { pair, detail, aas, io, framework, viewerId } = view
  const readiness = useInferenceReadiness()
  const real = readiness.readinessOf(pair.model.id)
  const label = readinessLabel({ loaded: readiness.loaded, ready: real.ready, storeStatus: null, answersNotCompared: pair.model.answersNotCompared })
  const model = detail.model
  const dataset = detail.dataset
  // 잰 지표만 보인다. 하나도 없으면 「학습 결과 없음」 한 줄
  const metrics = performanceRows(pair.task, model?.metrics ?? {}).filter((m) => m.text !== NO_METRIC)
  const headline = metrics[0]
  const datasetName = datasetNameText(dataset?.name ?? detail.dataset_name)
  const { records, columns, format } = pairDatasetValues(dataset)
  const labels = dataset && dataset.label_classes.length ? dataset.label_classes.join(", ") : "—"
  // 공개 범위는 모델 · 데이터셋이 같은 한 값이다(사람 12-07). 파일은 추론 단추가 여는 대표 버전의 것
  const visibility = model?.visibility ?? dataset?.visibility ?? null
  const problem = model?.serving?.problem_type ?? model?.task_type ?? null
  const fileVersionId = model ? representativeVersionId(model) : null
  const lineage = model?.lineage.find((x) => x.ai_model_version_id === fileVersionId)
  const ancestry = model?.ancestry?.find((x) => x.ai_model_version_id === fileVersionId)
  const outputRows =
    io.kind === "ready" && io.outputs.length
      ? engineOutputRows(io.outputs)
      : (model?.output_notes ?? []).map((name) => ({ name, shape: "—", description: "—" }))

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        layout="pair"
        title={pair.title}
        image={getTaskThumbnail(pair.task)}
        imageAlt={`${pair.title} 미리보기`}
        version={pair.version}
        breadcrumb={{ label: "AI 페어", href: "/pairs" }}
        tags={pair.tags}
        badges={
          <>
            <TaskBadge task={pair.task} />
            <SourceBadge id={pair.id} />
            <Badge variant={label.kind === "ready" ? "default" : "secondary"} className="gap-1" data-testid="inference-badge" data-kind={label.kind} title={label.kind === "not_ready" ? real.reason ?? undefined : undefined}>
              <CheckCircle2 className="size-3.5" />
              {label.text}
            </Badge>
          </>
        }
        pairInfo={{
          dataset: { name: pair.dataset.name, totalSamples: pair.dataset.totalSamples, classCount: pair.dataset.classCount, fileType: pair.dataset.storage.fileType },
          model: { name: pair.model.name, framework: framework.text, version: pair.model.version, task: pair.model.task },
        }}
        primaryAction={label.kind === "ready" ? { label: "추론해 보기", icon: Rocket, href: deployEntryHref(pair.model.id), newTab: true, testId: "infer-link", state: "ready" } : undefined}
        actions={<TrainLink href={trainLinkFor(pair.model.id)} label="이 모델로 학습" />}
      />

      {label.kind === "not_ready" && real.reason && (
        <p className="text-sm text-muted-foreground" data-testid="infer-reason">
          추론해 보기가 없는 까닭 — {real.reason}
        </p>
      )}

      {ancestry && <AncestryLine ancestry={ancestry} />}

      {lineage && <LineageLine lineage={lineage} viewerId={viewerId} />}

      {model && fileVersionId !== null && <ModelFiles versionId={fileVersionId} files={versionFilesAt(model, fileVersionId)} />}

      {/* 세부 정보: 학습 · 성능 · 입력 · 출력 */}
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">세부 정보</h2>

        <div className={cn("grid grid-cols-2 gap-4", headline ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          <StatTile label="작업 종류" value={taskWord(pair.task)} accent />
          <StatTile label="프레임워크" value={framework.text} />
          <StatTile label="모델 버전" value={pair.model.version} />
          {headline && <StatTile label={headline.label} value={headline.text} accent />}
        </div>
        <FrameworkSource framework={framework} />

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="size-4 text-primary" />
                기본 정보
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4" data-testid="pair-info">
              <p className="leading-relaxed text-muted-foreground">{dash(pair.description)}</p>
              <Separator />
              <div>
                <InfoRow label="데이터셋" value={datasetName} />
                <InfoRow label="모델" value={detail.model_name} />
                <InfoRow label="AI 페어 번호" value={detail.aas_composition_id} />
                <InfoRow label="AAS 식별자" value={<span className="break-all font-mono text-xs">{dash(detail.aas_identifier)}</span>} />
                <InfoRow label="AAS 버전" value={dash(detail.aas_version_label)} />
                <InfoRow label="만든 날" value={detail.created_at ? detail.created_at.slice(0, 10) : "—"} />
                <InfoRow label="라이선스" value={dash(dataset?.license)} />
                {visibility && <InfoRow label="공개 범위" value={VISIBILITY_WORDS[visibility]} />}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {aas ? (
                  <AasActions
                    entityId={pair.id}
                    entityKind="model"
                    title={pair.title}
                    versionMeta={[{ version: aas.versionLabel ?? "—", date: detail.created_at?.slice(0, 10) ?? "—", author: "—", changes: "AI 페어에 저장된 AAS" }]}
                    env={aas.env}
                    editable={false}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground" data-testid="aas-missing">
                    AAS 없음 — 이 AI 페어에는 저장된 AAS 가 없습니다{detail.environment_omitted === "too_large" ? "(용량이 커서 표시하지 않습니다)" : ""}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Timer className="size-4 text-primary" />
                학습 및 성능 요약
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div>
                <div className="grid grid-cols-2 gap-2" data-testid="performance">
                  {metrics.map((m) => (
                    <div key={m.name} className="flex flex-col gap-0.5 rounded-xl border border-border p-3">
                      <span className="text-xs text-muted-foreground text-pretty">{m.label}</span>
                      <span className="text-xl font-semibold tabular-nums text-primary">{m.text}</span>
                    </div>
                  ))}
                  {metrics.length === 0 && <p className="col-span-2 text-sm text-muted-foreground">{NO_TRAIN_RESULT}</p>}
                </div>
                <MetricsSource fromAas={metrics.length > 0 && model?.metrics_source === "aas"} />
              </div>
              <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3">
                <span className="text-xs font-medium text-muted-foreground">학습 정보</span>
                <IoRow label="알고리즘" value={dash(model?.algorithm)} />
                <IoRow label="버전" value={model ? `${model.version_count}개 · 마지막 ${model.latest_version?.version ?? "—"}` : "—"} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.75fr_1.65fr]">
          <Card className="min-w-0">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Database className="size-4" />
                </span>
                데이터셋 요약
              </CardTitle>
            </CardHeader>
            <CardContent data-testid="pair-dataset">
              <InfoRow label="이름" value={datasetName} />
              <InfoRow label="데이터 종류" value={dataset ? dataTypeText(pair.dataset) : "—"} />
              <InfoRow label="전체 건수" value={records} />
              <InfoRow label="열 수" value={columns} />
              <InfoRow label="정답 열" value={dash(dataset?.target)} />
              <InfoRow label="라벨" value={labels} />
              <InfoRow label="파일 형식" value={format} />
              {dataset?.annotation_file && <AnnotationFileRow file={dataset.annotation_file} />}
              <InfoRow label="버전" value={dash(dataset?.version?.version)} />
              <InfoRow label="출처" value={<span className="break-all">{dash(dataset?.source)}</span>} />
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ArrowRightLeft className="size-4" />
                </span>
                입력 · 출력 요약
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 xl:grid-cols-2">
                <section className="min-w-0 xl:border-r xl:border-border xl:pr-6">
                  <InfoRow label="입력 형태" value={dataTypeText(pair.model)} />
                  <InfoRow label="데이터 명" value={datasetName} />
                  <div className="mt-5">
                    <EngineInputTable io={io} foldOver={TABLE_FOLD_OVER} />
                    <AasInputNotes notes={model?.input_notes} io={io} />
                  </div>
                </section>
                <section className="min-w-0">
                  {problem && <InfoRow label="출력 형태" value={taskWord(problem)} />}
                  <InfoRow label="출력 항목" value={outputRows.map((o) => o.name).join(" / ") || "—"} />
                  <div className="mt-5">
                    <OutputTable rows={outputRows} foldOver={TABLE_FOLD_OVER} hideEmptyColumns note={io.kind === "ready" && io.outputs.some((o) => o.size !== undefined) ? OUTPUT_SIZE_NOTE : undefined} />
                  </div>
                </section>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 데이터셋 · 모델 자세히 보기 */}
      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Card className="min-w-0 border-chart-3/20 bg-chart-3/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="size-4 text-chart-3" />
              데이터셋 자세히 보기
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <PreviewHead image={getTaskThumbnail(pair.dataset.task)} name={datasetName} line={`건수 ${records} · 라벨 ${labels}`} />
            <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{dash(dataset?.description)}</p>
            <Link href={`/datasets/${datasetEntryId(detail.ai_dataset_id)}`} className={cn(buttonVariants({ variant: "outline" }), "mt-auto w-full bg-card")}>
              <Database data-icon="inline-start" />
              데이터셋 화면으로 이동
              <ArrowRight data-icon="inline-end" />
            </Link>
          </CardContent>
        </Card>

        <Card className="min-w-0 border-primary/30 bg-primary/5 shadow-sm ring-1 ring-primary/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="size-4 text-primary" />
              모델 자세히 보기
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4" data-testid="pair-model">
            <PreviewHead image={getTaskThumbnail(pair.model.task)} name={detail.model_name} line={`${framework.text} · ${taskWord(pair.model.task)} · ${pair.model.version}`} />
            <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{dash(model?.description)}</p>
            {model && (
              <Link href={modelHref(representativeVersionId(model))} className={cn(buttonVariants(), "mt-auto w-full")}>
                <Cpu data-icon="inline-start" />
                모델 화면으로 이동
                <ArrowRight data-icon="inline-end" />
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 적용 환경 및 배경 — 등록 때 받는 칸이 아직 없다. 맨 아래에 접어 둔다(사람 12-07): 뒤에 자동으로 뽑은 값이 들어갈 자리 */}
      <Card className="overflow-hidden py-0">
        <details className="group" data-testid="pair-context">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-muted/20 px-6 py-5 [&::-webkit-details-marker]:hidden">
            <div className="flex flex-col gap-1.5">
              <CardTitle className="text-xl font-semibold tracking-tight">적용 환경 및 배경</CardTitle>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" />
                등록할 때 받지 않은 항목이라 비어 있습니다.
              </p>
            </div>
            <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <CardContent className="border-t border-border p-6">
            <div className="grid gap-x-8 gap-y-8 md:grid-cols-2 lg:grid-cols-4">
              <ContextBlock icon={Building2} title="적용 환경" />
              <ContextBlock icon={HelpCircle} title="등장 배경" />
              <ContextBlock icon={Target} title="이 AI 페어의 목적" />
              <ContextBlock icon={Zap} title="핵심 강점" />
            </div>
            <div className="mt-8 border-t border-border pt-6">
              <div className="flex flex-col gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Sparkles className="size-3.5" />
                  </span>
                  주요 활용 범위
                </span>
                <p className="text-sm text-muted-foreground">—</p>
              </div>
            </div>
          </CardContent>
        </details>
      </Card>
    </div>
  )
}

function ContextBlock({ icon: Icon, title }: { icon: typeof HelpCircle; title: string }) {
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">—</p>
    </div>
  )
}

function IoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-all text-right font-medium">{value}</span>
    </div>
  )
}

function PreviewHead({ image, name, line }: { image: string; name: string; line: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
        <Image src={image} alt={name} fill className="object-cover" sizes="56px" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="break-words font-semibold leading-tight">{name}</span>
        <span className="break-words text-xs text-muted-foreground">{line}</span>
      </div>
    </div>
  )
}
