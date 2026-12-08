"use client"

import Image from "next/image"
import Link from "next/link"
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Boxes,
  Building2,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  GitBranch,
  History,
  Mail,
  Rocket,
  Server,
  ShieldCheck,
  ShieldAlert,
  SplitSquareHorizontal,
  Target,
  TrendingUp,
  User,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AasActions } from "@/components/registry/aas-actions"
import { DetailHeader } from "@/components/registry/detail-header"
import { TrainLink, trainLinkFor } from "@/components/registry/next-actions"
import { TaskBadge } from "@/components/registry/task-badge"
import { detailTrainingLine, type TrainingDatasetInfo } from "@/lib/register/training-dataset-line"
import { buildModelAasEnv } from "@/lib/aas/mock-aas"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { getDataset, getTaskThumbnail, NO_METRIC, type Dataset, type Model, type TreeNode } from "@/lib/registry-data"
import { cn } from "@/lib/utils"
import { EngineConflictPanel } from "@/components/registry/engine-conflict-panel"
import type { DatasetHints } from "@/lib/register/conflict-candidates"
import { ReprepareButton } from "@/components/registry/reprepare-panel"
import { ReviewStatusLine } from "@/components/registry/review-status-line"
import { detailPanelVersions } from "@/lib/registry/detail-versions"
import { laterVersionLineFor } from "@/lib/registry/later-version"
import { inferenceReason as inferenceReasonOf, type InferenceEntry } from "@/lib/inference/readiness-reason"
import { READY_UNCOMPARED_WORD } from "@/lib/register/code-words"
import { deployEntryHref } from "@/lib/registry/model-links"
import { ModelFiles } from "@/components/model/model-files"
import { AncestryLine } from "@/components/registry/ancestry-line"
import { LineageLine } from "@/components/registry/lineage-line"
import type { CatalogLineage, CatalogVersionFiles } from "@/lib/registry/catalog-types"
import { formatFileSize } from "@/components/registry/aas-viewer"
import { AasInputNotes, EngineInputTable, engineOutputRows, FrameworkSource, MetricsSource, OUTPUT_SIZE_NOTE, OutputTable, RegisteredCard } from "@/components/registry/detail-values"
import type { Visibility } from "@/lib/register/model-card"
import { dataTypeText, performanceRows, type EngineIo, type SupportedFramework } from "@/lib/registry/detail-view"
import { taskWord } from "@/lib/register/code-words"

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

function formatCompact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
  return String(n)
}

function SpecRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate whitespace-nowrap text-right font-medium">
        {value}
      </span>
    </div>
  )
}

/** Section heading used inside the large containers. */
function SectionTitle({ icon: Icon, children }: { icon: typeof Cpu; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-base font-semibold">
      <Icon className="size-4 text-primary" />
      {children}
    </h2>
  )
}

function parseShape(shape: string): string[] {
  return shape
    .replace(/[[\]]/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
}

function DimensionTable({ rows }: { rows: { dim: number; size: string; info: string }[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">항목</th>
            <th className="px-3 py-2 font-medium">차원</th>
            <th className="px-3 py-2 font-medium">의미</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.dim} className="border-b border-border/60 last:border-0">
              <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.dim}</td>
              <td className="px-3 py-2 font-mono text-xs font-medium">{r.size}</td>
              <td className="px-3 py-2 text-pretty">{r.info}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function flattenTree(node: TreeNode): TreeNode[] {
  const out: TreeNode[] = [node]
  node.children?.forEach((child) => out.push(...flattenTree(child)))
  return out
}

/** A single node in the model tree, drawn with a connector rail to its children. */
function LineageNode({ node, depth }: { node: TreeNode; depth: number }) {
  const children = node.children ?? []
  const isRoot = depth === 0

  return (
    <div className="flex flex-col">
      <div className="relative flex gap-3">
        {/* Marker + vertical connector to the next node. */}
        <div className="relative flex flex-col items-center pt-1">
          <span
            className={cn(
              "flex size-3 shrink-0 items-center justify-center rounded-full",
              isRoot ? "bg-primary" : "bg-primary/40",
            )}
          />
          {children.length > 0 && (
            <span aria-hidden className="mt-1 w-px flex-1 bg-border" />
          )}
        </div>

        {/* Node card */}
        <div className="mb-3 flex flex-1 flex-col gap-2 rounded-xl border border-border bg-card p-4">
          <span className="truncate whitespace-nowrap font-semibold leading-tight" title={node.name}>
            {node.name}
          </span>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>파일 용량 {node.size}</span>
            <span>{node.createdAt}</span>
          </div>
        </div>
      </div>

      {/* Children rendered recursively to form the tree. */}
      {children.map((child) => (
        <LineageNode key={child.id} node={child} depth={depth + 1} />
      ))}
    </div>
  )
}

function Lineage({ root }: { root: TreeNode }) {
  return (
    <div className="flex flex-col">
      <LineageNode node={root} depth={0} />
    </div>
  )
}

// 추론 화면으로 들어갈 수 있는지. 서버 페이지가 AAS 계약과 DE 연결을 보고 정한다.
export type { InferenceEntry }

// 진짜 줄(DB)의 AAS: 짝에 저장된 AAS 의 모델 쪽 환경 + 그 짝의 AAS 판 이름. null 이면 짝 · AAS 가 없는 모델.
export type RealAas = { env: AasEnvironment; versionLabel: string | null; createdAt?: string | null } | null

// 진짜 줄이 실제로 쓰는 값(엔진 입력 계약 · 고친 도구 · 지표). metrics 는 비율 그대로(0 ~ 1).
export type RealValues = { io: EngineIo; framework: SupportedFramework; metrics: Record<string, number>; metricsFromAas: boolean; inputNotes?: string[] }

// dataset · aas: 진짜 줄(`reg-…`)일 때 부르는 쪽이 준다. aas 가 undefined 면 견본 줄이다(견본 데이터셋 · 지어낸 AAS).
export function ModelDetail({
  model,
  inference,
  dataset: datasetProp,
  aas,
  registered,
  selectedVersion,
  files,
  trainLineage,
  viewerId = null,
  trainModelId,
  values,
}: {
  model: Model
  // 진짜 줄일 때만. 없으면 견본 줄이라 9월 판 값을 그대로 보인다
  values?: RealValues
  // 「이 모델로 학습」 이 미리 고를 주소 번호(reg-N). 없으면 model.id
  trainModelId?: string
  inference: InferenceEntry
  dataset?: Dataset
  aas?: RealAas
  // 진짜 줄일 때만: 엔진 판정의 어긋남을 보이고 고치는 자리(0152)에 줄 판 번호와 이미 고친 칸
  registered?: { versionId: number; overrides: unknown; visibility: Visibility | null; trainingDataset?: TrainingDatasetInfo; hints?: DatasetHints }
  // 진짜 줄일 때만: 주소 reg-N 의 N 번 버전을 고른 채로 보인다(label 은 그 버전의 이름 — 목록에 없으면 null)
  selectedVersion?: { versionId: number; label: string | null }
  // 진짜 줄일 때만: 고른 판의 모델 · 데이터셋 파일(0221). 있으면 판 아래에 내려받기 단추 둘을 둔다 — 견본 줄에는 내지 않는다
  files?: CatalogVersionFiles
  /** 고른 버전이 학습에서 나왔을 때만(0233). */
  trainLineage?: CatalogLineage
  viewerId?: number | null
}) {
  const real = aas !== undefined
  // 확인 줄은 고른 판을, 어긋남 자리는 등록한 판을 본다(고친 값은 등록한 판에 저장된다)
  const panels = registered ? detailPanelVersions(registered.versionId, selectedVersion?.versionId) : null
  const inferenceReady = inference.state === "ready"
  const trainingLine = registered ? detailTrainingLine(registered.trainingDataset, registered.versionId, selectedVersion?.versionId) : null
  const inferenceReason = inferenceReasonOf(inference) ?? undefined
  const dataset = datasetProp ?? getDataset(model.datasetId)
  const inputExample = dataset?.sampleImages?.[0] ?? dataset?.image ?? model.image
  const inputShape = model.inputs[0]?.shape ?? "—"
  const inputFormat = model.inputs[0]?.type ?? "—"
  const outputShape = model.outputs[0]?.shape ?? "—"
  const outputFormats = Array.from(new Set(model.outputs.map((o) => o.type))).join(", ")
  const returnValues = model.outputs.map((o) => o.name).join(" / ")
  const hardware = model.supportedEnv.filter((env) => !/runtime/i.test(env)).join(", ")

  // Only show the sample thumbnail when the data type is actually an image.
  const isImageDataType = (value?: string) => !!value && /이미지|image|mask/i.test(value)
  const inputIsImage = isImageDataType(dataset?.dataType)
  const hasOutputImage = !!model.resultImage

  const lineage = model.tree ? flattenTree(model.tree) : []
  // 진짜 줄은 가장 새 버전을 만든 날(버전 목록은 새 것부터). 나무의 날짜는 모델을 처음 만든 날이다
  const lastUpdated = (real ? undefined : lineage[lineage.length - 1]?.createdAt) ?? model.versions?.[0]?.date ?? "—"
  // 파일 용량은 고른 버전의 모델 파일에서
  const treeRoot = model.tree && files?.model ? { ...model.tree, size: formatFileSize(files.model.size_bytes) } : model.tree

  // Dimension tables derived from the model's declared shapes.
  const inputDimMeanings = ["묶음 크기", "채널", "높이", "너비"]
  const inputDimRows = parseShape(inputShape).map((size, i) => ({
    dim: i + 1,
    size,
    info: inputDimMeanings[i] ?? "—",
  }))
  const outputDimMeanings = ["검출된 객체 수 (가변)", "[x1, y1, x2, y2]"]
  const outputDimRows = parseShape(outputShape).map((size, i) => ({
    dim: i + 1,
    size,
    info: outputDimMeanings[i] ?? "—",
  }))

  const summaryItems = [
    { icon: Target, label: "적용 분야", value: model.application },
    { icon: Boxes, label: "주요 기능", value: model.mainFunction },
    { icon: TrendingUp, label: "기대 효과", value: model.expectedEffect },
  ]

  // 진짜 줄은 그 과제의 지표만. 견본 줄은 9월 판의 네 칸(값은 % 라 비율로 되돌린다)
  const perfRows = values
    ? performanceRows(model.task, values.metrics)
    : performanceRows("Classification", {
        accuracy: model.accuracy / 100,
        precision: model.precision / 100,
        recall: model.recall / 100,
        f1: model.f1 / 100,
      })
  const frameworkText = values ? values.framework.text : model.framework
  const language = values && model.programLanguage !== "—" ? model.programLanguage : "Python"
  const outputRows =
    values?.io.kind === "ready" && values.io.outputs.length
      ? engineOutputRows(values.io.outputs)
      : model.outputs.map((o) => ({ name: o.name, shape: o.shape, description: o.description }))
  const outputNames = values?.io.kind === "ready" ? values.io.outputs.map((o) => o.name) : model.outputItems

  // Task-appropriate headline metric shown in the header.
  const seed = hashString(model.id)
  const downloads = 1500 + (seed % 8000)
  const favorites = 60 + (seed % 400)

  // 진짜 줄은 내려받기 · 즐겨찾기 수를 모으지 않아 칸 자체를 보이지 않는다(늘 「—」 인 칸은 두지 않음 · 0233 검증 12-07). 견본의 수는 모델 번호에서 지어낸 값이다
  const headerStats = real
    ? []
    : [
        { label: "내려받기", value: formatCompact(downloads) },
        { label: "즐겨찾기", value: String(favorites) },
      ]

  const triggerClass = "data-active:text-foreground after:bg-primary"

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        image={getTaskThumbnail(model.task)}
        imageAlt={`${model.name} 미리보기`}
        title={model.name}
        version={model.version}
        versions={model.versions}
        selectedVersion={selectedVersion?.label ?? undefined}
        versionNo={selectedVersion?.versionId}
        breadcrumb={{ label: "AI 모델", href: "/models" }}
        tags={model.tags}
        badges={
          <>
            <TaskBadge task={model.task} />
            <Badge
              title={inferenceReason}
              className={cn("gap-1 border-success/30 bg-success/15 text-success", !inferenceReady && "border-border bg-muted text-muted-foreground")}
            >
              {inferenceReady ? <ShieldCheck className="size-3" /> : <ShieldAlert className="size-3" />}
              {inferenceReady ? (model.answersNotCompared ? READY_UNCOMPARED_WORD : "추론 가능") : "추론 준비 안 됨"}
            </Badge>
          </>
        }
        stats={headerStats}
        primaryAction={{
          label: "추론하기",
          icon: Rocket,
          href: deployEntryHref(model.id),
          newTab: true,
          disabled: !inferenceReady,
          disabledReason: inferenceReason,
          testId: "infer-link",
          state: inferenceReady ? "ready" : "not_ready",
        }}
        actions={
          <>
          <TrainLink href={trainLinkFor(trainModelId ?? model.id)} label="이 모델로 학습" />
          {!real ? (
            <AasActions
              entityId={model.id}
              entityKind="model"
              title={model.name}
              versionMeta={model.versions}
              env={buildModelAasEnv(model)}
            />
          ) : aas ? (
            // AAS 는 짝 단위로 한 개 저장돼 있다(모델 판마다 다른 AAS 가 아니다) — 판 목록을 그대로 붙이지 않고 저장된 AAS 한 판만 보인다
            <AasActions
              entityId={model.id}
              entityKind="model"
              title={model.name}
              versionMeta={[{ version: aas.versionLabel ?? "—", date: aas.createdAt?.slice(0, 10) ?? "—", author: "—", changes: "AI 페어에 저장된 AAS" }]}
              env={aas.env}
              editable={false}
            />
          ) : (
            <span className="text-sm text-muted-foreground" data-testid="aas-missing">AAS 없음 — 이 모델은 AI 페어 · AAS 가 등록되지 않았습니다</span>
          )}
          </>
        }
      />

      {!inferenceReady && inferenceReason && (
        <p className="text-sm text-muted-foreground" data-testid="infer-reason">
          추론하기가 꺼진 까닭 — {inferenceReason}
        </p>
      )}

      {registered && laterVersionLineFor(registered.versionId, selectedVersion?.versionId) && (
        <p className="text-sm text-muted-foreground" data-testid="later-version-line">
          {laterVersionLineFor(registered.versionId, selectedVersion?.versionId)}
        </p>
      )}

      {panels && <ReviewStatusLine versionId={panels.reviewVersionId} />}

      {real && selectedVersion && <ReprepareButton key={selectedVersion.versionId} versionId={selectedVersion.versionId} />}

      {real && model.ancestry && <AncestryLine ancestry={model.ancestry} />}

      {real && trainLineage && <LineageLine lineage={trainLineage} viewerId={viewerId} />}

      {real && selectedVersion && files && <ModelFiles key={selectedVersion.versionId} versionId={selectedVersion.versionId} files={files} />}

      {registered && panels && (
        <EngineConflictPanel
          versionId={panels.conflictVersionId}
          savedOverrides={registered.overrides}
          versionNote={panels.conflictNote}
          shownBelow={values?.framework.override ? ["ai_framework"] : []}
          hints={registered.hints}
        />
      )}

      <Tabs defaultValue="overview" className="gap-6">
        <div className="-mx-4 overflow-x-auto border-b border-border px-4 md:mx-0 md:px-0">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className={triggerClass}>
              개요
            </TabsTrigger>

            <TabsTrigger value="details" className={triggerClass}>
              모델 세부 사항
            </TabsTrigger>

            <TabsTrigger value="history" className={triggerClass}>
              버전 기록
            </TabsTrigger>
          </TabsList>
        </div>
        {/* ---------------------------- TAB 1: 개요 ---------------------------- */}
        <TabsContent value="overview">
          <div className="flex flex-col gap-6">
              {/* Row 1: 모델 설명 | 학습 성능 */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
                {/* 모델 설명 */}
                <div className="flex min-h-[280px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <SectionTitle icon={Target}>모델 설명</SectionTitle>

                  {registered?.visibility ? (
                    <div className="mt-5">
                      <RegisteredCard summary={model.description} keywords={model.tags} visibility={registered.visibility} />
                    </div>
                  ) : (
                    <p className="mt-5 text-base leading-7 text-muted-foreground text-pretty">
                      {model.description}
                    </p>
                  )}

                  <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3">
                    {summaryItems.map((item) => (
                      <div
                        key={item.label}
                        className="flex min-w-0 flex-col gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <item.icon className="size-3.5" />
                          </span>

                          <span className="text-sm font-medium text-foreground">
                            {item.label}
                          </span>
                        </div>

                        <p className="pl-8 text-sm leading-5 text-muted-foreground text-pretty">
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 학습 성능 */}
                <div className="flex min-h-[280px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <SectionTitle icon={TrendingUp}>학습 성능</SectionTitle>

                  <div className="mt-5 grid flex-1 auto-rows-fr grid-cols-2" data-testid="performance">
                    {perfRows.map((m, index) => (
                      <div
                        key={m.name}
                        className={cn(
                          "flex flex-col justify-center px-6 py-4",
                          index % 2 === 1 && "border-l border-border",
                          index >= 2 && "border-t border-border",
                        )}
                      >
                        <span className="text-xs font-medium text-muted-foreground">
                          {m.label}
                        </span>

                        <span className="mt-2 text-2xl font-semibold tabular-nums text-primary">
                          {m.text}
                        </span>
                      </div>
                    ))}
                    {perfRows.length === 0 && <p className="col-span-2 text-sm text-muted-foreground">{NO_METRIC}</p>}
                  </div>
                  <MetricsSource fromAas={values?.metricsFromAas ?? false} />
                </div>
              </div>

              <Separator />

              {/* Row 2: 학습 데이터셋 | 지원 환경 */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
                {/* 학습 데이터셋 */}
                <div className="flex min-h-[280px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <SectionTitle icon={Database}>학습 데이터셋</SectionTitle>
                  {trainingLine && (
                    <p className={`mt-4 text-sm font-medium ${registered?.trainingDataset?.state === "linked" ? "text-foreground" : "rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-950"}`} data-testid="detail-training-dataset" data-state={registered?.trainingDataset?.state}>
                      {trainingLine}
                    </p>
                  )}
                  {dataset ? (
                    <>
                      <div className="mt-5 flex items-center gap-4">
                        <span className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                          <Image
                            src={getTaskThumbnail(dataset.task)}
                            alt={`${dataset.name} 썸네일`}
                            fill
                            className="object-cover"
                            sizes="64px"
                          />
                        </span>

                        <div className="flex min-w-0 flex-col gap-2">
                          <span className="font-semibold leading-tight text-pretty">
                            {dataset.name}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            <TaskBadge task={dataset.task} />
                            <span className="font-mono text-xs text-muted-foreground">
                              {dataset.storage.fileType}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 grid grid-cols-3 divide-x divide-border">
                        <div className="flex flex-col gap-1 pr-4">
                          <span className="text-xs text-muted-foreground">샘플 수</span>
                          <span className="text-sm font-semibold tabular-nums">
                            {dataset.totalSamples}
                          </span>
                        </div>

                        <div className="flex flex-col gap-1 px-4">
                          <span className="text-xs text-muted-foreground">라벨 수</span>
                          <span className="text-sm font-semibold tabular-nums">
                            {real && dataset.classCount === 0 ? "—" : `${dataset.classCount}종`}
                          </span>
                        </div>

                        <div className="flex flex-col gap-1 pl-4">
                          <span className="text-xs text-muted-foreground">데이터 분할</span>
                          <span className="text-sm font-semibold tabular-nums">
                            {real ? (dataset.splitText ?? "—") : dataset.splitRatio.join(" / ")}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            학습/검증/시험{real ? (dataset.splitText ? " · AAS 에서" : " · AAS 에 없음") : ""}
                          </span>
                        </div>
                      </div>

                      <Link
                        href={`/datasets/${dataset.id}`}
                        className={cn(
                          buttonVariants({ variant: "outline" }),
                          "mt-auto w-full",
                        )}
                      >
                        <Database data-icon="inline-start" />
                        AI 데이터셋 보기
                        <ExternalLink data-icon="inline-end" />
                      </Link>
                    </>
                  ) : (
                    <p className="mt-5 text-sm text-muted-foreground">
                      연결된 학습 데이터셋이 없습니다.
                    </p>
                  )}
                </div>

                {/* 지원 환경 */}
                <div className="flex min-h-[280px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <SectionTitle icon={Server}>지원 환경</SectionTitle>

                  <div className="mt-5 flex flex-col gap-5">
                    <div className="flex items-center gap-4">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Code2 className="size-4" />
                      </span>

                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium">{language}</span>
                        <span className="text-xs text-muted-foreground">
                          프로그래밍 언어
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Boxes className="size-4" />
                      </span>

                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium" data-testid="supported-framework">{frameworkText}</span>
                        <span className="text-xs text-muted-foreground">프레임워크</span>
                        {values && <FrameworkSource framework={values.framework} />}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Cpu className="size-4" />
                      </span>

                      <div className="flex flex-col gap-1">
                        <span
                          className="max-w-64 truncate whitespace-nowrap text-xs font-medium"
                          title={hardware}
                        >
                          {hardware || "—"}
                        </span>
                        <span className="text-xs text-muted-foreground">하드웨어{real && !hardware ? " (AI 엔진이 알려 주지 않음)" : ""}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 3: 입력 | 출력 */}
              <div className="hidden">
                {/* Input */}
                <div className="flex min-h-[300px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <ArrowDownToLine className="size-4" />
                    </span>
                    <span className="text-base font-semibold">입력</span>
                  </div>

                  <div className={`mt-5 grid gap-5 ${inputIsImage ? "sm:grid-cols-[180px_1fr]" : ""}`}>
                    {inputIsImage && (
                      <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-border bg-muted">
                        <Image
                          src={inputExample || "/placeholder.svg"}
                          alt={`${model.name} 입력 데이터 예시`}
                          fill
                          className="object-cover"
                          sizes="180px"
                        />
                      </div>
                    )}

                    <div className="flex flex-col divide-y divide-border/60">
                      <SpecRow label="데이터 명" value={dataset?.name ?? "—"} />
                      <SpecRow label="데이터 종류" value={dataTypeText(dataset)} />
                      <SpecRow label="차원" value={<span className="font-mono text-xs">{inputShape}</span>} />
                    </div>
                  </div>
                </div>

                {/* Flow arrow */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-primary shadow-sm lg:flex"
                >
                  <ArrowRight className="size-4" />
                </span>

                {/* Output */}
                <div className="flex min-h-[300px] flex-col rounded-3xl border border-border bg-card p-6 md:p-8">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-chart-2/10 text-chart-2">
                      <ArrowUpFromLine className="size-4" />
                    </span>
                    <span className="text-base font-semibold">출력</span>
                  </div>

                  <div className={`mt-5 grid gap-5 ${hasOutputImage ? "sm:grid-cols-[180px_1fr]" : ""}`}>
                    {hasOutputImage && (
                      <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-border bg-muted">
                        <Image
                          src={model.resultImage || "/placeholder.svg"}
                          alt={`${model.name} 출력 결과 예시`}
                          fill
                          className="object-cover"
                          sizes="180px"
                        />
                      </div>
                    )}

                    <div className="flex flex-col divide-y divide-border/60">
                      <SpecRow
                        label="출력 형태"
                        value={model.outputFormat}
                      />
                      <SpecRow
                        label="출력 항목"
                        value={model.outputItems.join(" / ")}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
        </TabsContent>

        {/* ----------------------- TAB 2: 모델 세부 사항 ----------------------- */}
        <TabsContent value="details">
          <Card className="overflow-hidden">
            <CardContent className="flex flex-col p-0">
              {/* Summary Bar */}
              <div className="grid grid-cols-2 border-b border-border md:grid-cols-4">
                {[
                  { icon: Target, label: "모델 유형", value: taskWord(model.task) },
                  { icon: Boxes, label: "프레임워크", value: frameworkText },
                  { icon: Code2, label: "언어", value: model.programLanguage },
                  { icon: History, label: "버전", value: model.version },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-3 border-b border-r border-border p-4 last:border-r-0 md:border-b-0"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <item.icon className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-xs text-muted-foreground">{item.label}</span>
                      <span className="truncate text-sm font-semibold">{item.value}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Row 1: 입력 정보 | 출력 정보 */}
              <div className="overflow-hidden rounded-3xl border border-border bg-card">
                <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1fr_1px_1fr]">
                  <div className="min-h-[300px] p-6 md:p-8">
                    <SectionTitle icon={ArrowDownToLine}>입력 정보</SectionTitle>

                    <div className="mt-5 flex flex-col divide-y divide-border/60">
                      <SpecRow label="입력 형태" value={dataTypeText(dataset, model)} />
                      <SpecRow label="데이터 명" value={dataset?.name ?? "—"} />
                    </div>

                    <div className="mt-6">
                      {values ? <EngineInputTable io={values.io} /> : <DimensionTable rows={inputDimRows} />}
                      <AasInputNotes notes={values?.inputNotes} io={values?.io} />
                    </div>
                  </div>

                  <div className="hidden bg-border lg:block" />

                  <div className="min-h-[300px] p-6 md:p-8">
                    <SectionTitle icon={ArrowUpFromLine}>출력 정보</SectionTitle>

                    <div className="mt-5 flex flex-col divide-y divide-border/60">
                      <SpecRow label="출력 형태" value={model.outputFormat || "—"} />
                      <SpecRow label="출력 항목" value={outputNames.join(" / ") || "—"} />
                    </div>

                    <div className="mt-6">
                      <OutputTable rows={outputRows} note={values?.io.kind === "ready" && values.io.outputs.some((o) => o.size !== undefined) ? OUTPUT_SIZE_NOTE : undefined} />
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Row 2: 학습 결과 상세 */}
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="flex flex-col gap-5 p-6 md:p-8">
                  <SectionTitle icon={TrendingUp}>학습 결과 상세</SectionTitle>

                  <div className="grid grid-cols-1 gap-3" data-testid="performance-detail">
                    {perfRows.map((metric) => (
                      <div
                        key={metric.name}
                        className="flex items-center justify-between gap-6 rounded-xl border border-border p-4"
                      >
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-semibold">{metric.label}</span>
                          <span className="text-xs leading-relaxed text-muted-foreground">
                            {metric.hint}
                          </span>
                        </div>

                        <div className="shrink-0 text-2xl font-semibold tabular-nums text-primary">
                          {metric.text}
                        </div>
                      </div>
                    ))}
                    {perfRows.length === 0 && <p className="text-sm text-muted-foreground">{NO_METRIC}</p>}
                  </div>
                  <MetricsSource fromAas={values?.metricsFromAas ?? false} />
                </div>

                <div className="flex flex-col gap-5 border-t border-border p-6 md:p-8 lg:border-l lg:border-t-0">
                  <SectionTitle icon={FileCode2}>학습 결과 그래프</SectionTitle>

                  <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-muted">
                    <Image
                      src={model.resultImage || "/placeholder.svg"}
                      alt={`${model.name} 학습 결과 이미지`}
                      fill
                      className="object-cover"
                      sizes="(min-width: 1024px) 420px, 100vw"
                    />
                  </div>

                  <p className="text-sm leading-relaxed text-muted-foreground">
                    학습 결과 그래프는 아직 등록되지 않았습니다.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ----------------------- TAB 3: 버전 히스토리 ----------------------- */}
        <TabsContent value="history">
          <Card className="overflow-hidden">
            <CardContent className="grid grid-cols-1 p-0 lg:grid-cols-[1fr_1px_1fr]">
              {/* 모델 트리 */}
              <div className="flex min-h-[420px] flex-col gap-5 p-6 md:p-8">
                <SectionTitle icon={GitBranch}>모델 트리</SectionTitle>
                {model.tree ? (
                  <Lineage root={treeRoot ?? model.tree} />
                ) : (
                  <p className="text-sm text-muted-foreground">모델 트리 정보가 없습니다.</p>
                )}
              </div>

              <div className="hidden lg:block bg-border" />

              {/* 버전 관리 정보 */}
              <div className="flex min-h-[420px] flex-col gap-5 p-6 md:p-8">
                <SectionTitle icon={History}>버전 정보</SectionTitle>

                <div className="flex flex-col divide-y divide-border/60">
                  <SpecRow label="현재 버전" value={<span className="font-mono text-xs">{model.version}</span>} />
                  <SpecRow label="최종 수정" value={<span className="tabular-nums">{lastUpdated}</span>} />
                </div>

                <Separator />

                <div className="flex flex-col gap-4">
                  <h3 className="text-sm font-semibold">변경 기록</h3>

                  <div className="flex flex-col gap-3">
                    {model.versions.map((version) => (
                      <div
                        key={version.version}
                        className="rounded-xl border border-border p-4"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-semibold">{version.version}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {version.date}
                          </span>
                        </div>

                        <p className="mt-2 text-sm text-muted-foreground">
                          {version.changes}
                        </p>

                        <p className="mt-2 text-xs text-muted-foreground">
                          작성자: {version.author}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
