"use client"

import Image from "next/image"
import Link from "next/link"
import {
  ArrowRight,
  Boxes,
  Code2,
  Database,
  Download,
  GitBranch,
  Rocket,
  ShieldCheck,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AasActions } from "@/components/registry-engine/registry/aas-actions"
import { ReprepareButton } from "@/components/registry-engine/registry/reprepare-panel"
import { DetailHeader } from "@/components/registry-engine/registry/detail-header"
import { StatTile } from "@/components/registry-engine/registry/stat-tile"
import { KeyValueRow, SectionTitle, TEXT } from "@/components/registry-engine/registry/detail-text"
import { TaskBadge } from "@/components/registry-engine/registry/task-badge"
import { taskLabel } from "@/lib/works/plain"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { EngineConflictPanel } from "@/components/registry-engine/registry/engine-conflict-panel"
import { ReviewStatusLine } from "@/components/registry-engine/registry/review-status-line"
import { TrainLineageLine } from "@/components/registry-engine/registry/train-lineage-line"
import { MetricHelp, metricShortName } from "@/components/works/metric-help"
import { StorageFiles } from "@/components/registry-engine/storage/storage-files"
import { AttachmentList } from "@/components/registry-engine/registry/attachment-list"
import type { EngineRuntime } from "@/lib/data-source/contract"
import { inferenceReason, type InferenceEntry } from "@/lib/inference/readiness-reason"
import { detailPanelVersions } from "@/lib/registry/detail-versions"
import { runtimeView } from "@/lib/registry/runtime-view"
import type { TrainLineage } from "@/lib/registry/train-lineage"
import { deployEntryHref, trainHref } from "@/lib/registry/model-links"
import { getTaskThumbnail, type Dataset, type Model, type TreeNode } from "@/lib/registry-data"
import { datasetLabelNames } from "@/lib/registry/dataset-labels"
import { cn } from "@/lib/utils"

function inputDataType(task: Model["task"]): string {
  switch (task) {
    case "OCR":
      return "문서 이미지 (Document Image)"
    case "Anomaly Detection":
      return "시계열 신호 (Time-series)"
    case "Segmentation":
      return "이미지 (Image)"
    case "Classification":
      return "이미지 (Image)"
    default:
      return "이미지 (Image)"
  }
}

function primaryMetricLabel(task: Model["task"]): string {
  switch (task) {
    case "Anomaly Detection":
      return "ROC-AUC"
    case "Segmentation":
      return "mIoU"
    case "OCR":
      return "CER"
    case "Classification":
      return "Top-1"
    default:
      return "mAP@50"
  }
}

const NONE = "—"
// 0~1 비율 지표는 화면에서 % 로 읽는다(어댑터가 이미 % 값으로 바꿔 둔다).
const PERCENT_METRICS = new Set(["accuracy", "precision", "recall", "f1", "roc_auc", "auc"])

/** 등록된 모델의 측정 지표 한 줄. 이름은 DB 의 지표 이름을 그대로 쓴다. */
function measuredMetrics(model: Model): { label: string; value: string }[] {
  return model.metrics
    .filter((m) => Number.isFinite(m.value))
    .map((m) => ({ label: m.name, value: PERCENT_METRICS.has(m.name) ? `${m.value}%` : String(m.value) }))
}

const SpecRow = KeyValueRow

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
          <span className={cn("truncate whitespace-nowrap", TEXT.value)} title={node.name}>
            {node.name}
          </span>
          <div className={cn("flex flex-wrap gap-x-4 gap-y-1", TEXT.key)}>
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

/**
 * 모델 상세. 등록된 모델(번호 reg-N)은 페이지가 DB 에서 읽은 학습 데이터셋(dataset)과 원본 AAS(aasEnv)를 넘긴다.
 * 등록된 모델은 DB 에 없는 칸(다운로드 수 · 차원 의미 · 예시 그림 등)을 지어내지 않고 「—」로 두거나 숨긴다.
 */
/** 라이브(DB) 모델 상세에 더 붙는 값 — 페이지(서버)가 DB · AI 엔진에서 읽어 넘긴다. */
export type ModelDetailLive = {
  inference: InferenceEntry
  /** AI 엔진이 이 판을 실제로 실행하는 환경(0343). 없거나 null 이면 AAS 에 적힌 프레임워크를 그대로 보인다. */
  runtime?: EngineRuntime | null
  generatedSummary?: string | null
  registered: { versionId: number; overrides: unknown }
  selectedVersionId: number
  versionIds: number[]
  datasetVersionIds: number[]
  /** 고른 판이 학습으로 생긴 것이면 계보(0272). 옛 호출은 없음. */
  trainLineage?: TrainLineage | null
}

export function ModelDetail({
  model,
  dataset: catalogDataset,
  aasEnv,
  live,
}: {
  model: Model
  dataset?: Dataset | null
  aasEnv?: AasEnvironment | null
  live?: ModelDetailLive
}) {
  const inferenceReady = live?.inference.state === "ready"
  const notReadyReason = live ? inferenceReason(live.inference) : "AI 엔진 연결 정보를 읽지 못했습니다."
  const panels = live ? detailPanelVersions(live.registered.versionId, live.selectedVersionId) : null
  const dataset = catalogDataset ?? undefined
  const measured = measuredMetrics(model)
  // 프레임워크 칸은 AI 엔진이 실제로 실행하는 환경이 있으면 그것을, 없으면 AAS 값을 그대로 보인다.
  const runtime = runtimeView(model.framework, live?.runtime)
  // 전체 라벨 수: 입력 열 + 목표 변수(데이터셋 상세의 「라벨 수」와 같은 규칙)
  const datasetLabelCount = dataset ? datasetLabelNames(dataset).length || dataset.classCount : 0
  // 학습 데이터 칸의 꼬리표: 분류면 라벨 이름, 아니면 입력 열 이름
  const datasetChips = dataset ? (dataset.distribution.length ? dataset.distribution.map((c) => c.label) : dataset.featureColumns ?? []) : []

  const lineage = model.tree ? flattenTree(model.tree) : []
  const lastUpdated = lineage[lineage.length - 1]?.createdAt ?? model.versions?.[0]?.date ?? "—"

  const outputFormat = model.outputFormat || NONE
  const outputItems = (model.outputItems.length ? model.outputItems.join(" / ") : model.output) || NONE

  const triggerClass = "data-active:text-foreground after:bg-primary"

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      <DetailHeader
        image={model.image || getTaskThumbnail(model.task)}
        imageAlt={`${model.name} 미리보기`}
        title={model.name}
        version={model.version}
        versions={model.versions}
        parentBreadcrumb={{ label: "AI 학습 조합", href: "/pairs" }}
        breadcrumb={{ label: "AI 모델", href: "/models" }}
        tags={model.tags}
        badges={
          <>
            <TaskBadge task={model.task} />
            {inferenceReady && (
              <Badge className="gap-1 border-primary/20 bg-primary/10 text-primary">
                <ShieldCheck className="size-3" />
                추론 가능
              </Badge>
            )}
          </>
        }
        primaryAction={
          inferenceReady
            ? { label: "추론하기", icon: Rocket, href: deployEntryHref(model.id), newTab: true }
            : { label: "추론하기", icon: Rocket, disabled: true, disabledReason: notReadyReason ?? undefined }
        }
        secondaryAction={live && (
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={trainHref(live.registered.versionId)} />}
            className="h-12 grow basis-full rounded-2xl px-6 text-base sm:h-16 sm:grow-0 sm:basis-auto"
          >
            <GitBranch data-icon="inline-start" />
            학습하기
          </Button>
        )}
        actions={
          <>
            {aasEnv && <AasActions entityId={model.id} title={model.name} versionMeta={model.versions} env={aasEnv} />}
            {live && (
              <Dialog>
                <DialogTrigger render={<Button size="lg" />}>
                  <Download data-icon="inline-start" />
                  내려받기
                </DialogTrigger>
                <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>모델 관련 파일 내려받기</DialogTitle>
                    <DialogDescription>내려받을 파일을 선택하세요.</DialogDescription>
                  </DialogHeader>
                  <StorageFiles sources={[
                    ...live.versionIds.map((id) => ({ refTable: "model_version", refId: id })),
                    ...live.datasetVersionIds.map((id) => ({ refTable: "dataset_version", refId: id })),
                  ]} description="모델 버전과 학습 데이터셋에 연결된 파일입니다." />
                </DialogContent>
              </Dialog>
            )}
          </>
        }
      />

      {/* 라이브: AI 엔진 판정 · 다시 올리기 · 어긋남 고치기 · 학습으로 이어가기 */}
      {live && panels && (
        <div className="flex flex-col gap-3">
          {live.trainLineage && <TrainLineageLine lineage={live.trainLineage} />}
          <ReviewStatusLine versionId={panels.reviewVersionId} />
          <EngineConflictPanel versionId={panels.conflictVersionId} savedOverrides={live.registered.overrides} versionNote={panels.conflictNote} />
          {/* key: 판을 바꾸면 앞 판에서 읽은 상태를 남기지 않는다. */}
          <ReprepareButton key={live.selectedVersionId} versionId={live.selectedVersionId} ready={inferenceReady} />
        </div>
      )}

      <Tabs defaultValue="overview" className="gap-6">
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className={triggerClass}>
              모델 한눈에 보기
            </TabsTrigger>

            <TabsTrigger value="details" className={triggerClass}>
              모델 세부 사항
            </TabsTrigger>

            <TabsTrigger value="history" className={triggerClass}>
              버전 히스토리
            </TabsTrigger>
          </TabsList>
        </div>
        {/* ---------------------------- TAB 1: 개요 ---------------------------- */}
        <TabsContent value="overview" className="flex min-w-0 flex-col gap-6 data-hidden:hidden">
          <h2 className="text-2xl font-bold tracking-tight">모델 한눈에 보기</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="모델 역할" value={taskLabel(model.task)} />
            <StatTile label="프레임워크" value={runtime.value || NONE} hint={runtime.note ? "AAS 기록과 달라요" : undefined} />
            <StatTile label="언어" value={model.programLanguage || NONE} />
            <StatTile label="버전" value={model.version} />
          </div>
          <div className="flex flex-col gap-6">
              {/* Row 1: 학습 성능(넓게) | 모델 설명 · 지원 환경(좁게). 적용 분야 · 주요 기능 · 기대 효과는 등록 · AAS 어디에도 없는 칸이라 뺐다 */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* 학습 성능 */}
                <section className="flex flex-col rounded-xl border border-border bg-card p-6 md:p-8 lg:col-span-2">
                  <SectionTitle>학습 성능</SectionTitle>

                  {measured.length === 0 ? (
                    <p className={cn("mt-5", TEXT.note)}>측정된 성능 수치가 없습니다.</p>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {measured.map((m, i) => (
                        <div
                          key={m.label}
                          className={cn(
                            "flex flex-col gap-2 rounded-xl border px-5 py-4",
                            i === 0 ? "border-primary/30 bg-primary/5 sm:row-span-2 sm:justify-between" : "border-border bg-muted/30",
                          )}
                        >
                          <div className="flex flex-col gap-1">
                            {i === 0 && <span className="text-xs font-semibold text-primary">대표 지표</span>}
                            <span className={cn("inline-flex items-center gap-1.5", TEXT.key)}>
                              {metricShortName(m.label)}
                              <MetricHelp label={m.label} align={i % 2 ? "end" : "start"} />
                            </span>
                          </div>
                          <span className={cn("tabular-nums font-bold", i === 0 ? "text-5xl text-primary" : "text-2xl text-foreground")}>{m.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <div className="flex flex-col gap-6">
                  {/* 모델 설명: 등록 때 쓴 요약 한 줄 */}
                  <section className="flex flex-col rounded-xl border border-border bg-card p-6">
                    <SectionTitle>모델 설명</SectionTitle>
                    <p className={cn("mt-4 text-pretty", TEXT.body)}>
                      {live?.generatedSummary && live.generatedSummary !== "-" ? live.generatedSummary : model.description || NONE}
                    </p>
                  </section>

                  {/* 지원 환경: AAS 명판의 ProgramLanguage · AIFramework 만(하드웨어 칸은 AAS 에 없어 뺐다) */}
                  <section className="flex flex-col rounded-xl border border-border bg-card p-6">
                    <SectionTitle>지원 환경</SectionTitle>
                    <dl className="mt-4 flex flex-col gap-3">
                      {[
                        { icon: Code2, label: "언어", value: model.programLanguage || NONE },
                        { icon: Boxes, label: "프레임워크", value: runtime.value || NONE },
                      ].map((row) => (
                        <div key={row.label} className="flex min-w-0 items-center gap-3">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <row.icon aria-hidden className="size-4" />
                          </span>
                          <dt className={cn("w-20 shrink-0", TEXT.key)}>{row.label}</dt>
                          <dd className={cn("min-w-0 truncate", TEXT.value)} title={row.value}>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {runtime.note ? <p className="mt-3 text-xs text-muted-foreground">{runtime.note}</p> : null}
                  </section>
                </div>
              </div>

              {/* Row 2: 어떤 데이터로 배웠나요? */}
              {dataset ? (
                <section className="grid gap-8 rounded-2xl border border-primary/15 bg-primary/[0.04] p-6 md:p-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Database aria-hidden className="size-5" />
                      </span>
                      <h3 className="text-2xl font-bold tracking-tight">어떤 데이터로 배웠나요?</h3>
                    </div>
                    <p className="text-xl font-bold text-foreground">{dataset.name}</p>
                    <div className="flex flex-wrap gap-2 text-sm font-medium">
                      {[
                        dataset.totalSamples && dataset.totalSamples !== NONE ? `${dataset.totalSamples}건` : null,
                        // dataType 이 이미 「정형 데이터」 꼴이면 「데이터」를 또 붙이지 않는다
                        dataset.dataType ? (/데이터$/.test(dataset.dataType) ? dataset.dataType : `${dataset.dataType} 데이터`) : null,
                        datasetLabelCount ? `라벨 ${datasetLabelCount}개` : null,
                      ]
                        .filter(Boolean)
                        .map((chip) => (
                          <span key={chip} className="rounded-full bg-card px-3 py-1 text-primary">{chip}</span>
                        ))}
                    </div>
                    <p className={cn("text-pretty", TEXT.note)}>
                      현장 데이터가 이 학습 데이터와 비슷할수록 모델의 결과가 정확할 가능성이 높습니다.
                    </p>
                  </div>

                  <Link
                    href={`/datasets/${dataset.id}`}
                    className="flex items-center gap-5 rounded-2xl border border-primary/15 bg-card p-5 transition-shadow hover:shadow-md"
                  >
                    <span className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-lg bg-muted">
                      <Image src={dataset.image || "/placeholder.svg"} alt="" fill className="object-cover" sizes="128px" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-2">
                      <span className="text-lg font-semibold">{dataset.name}</span>
                      <span className={TEXT.note}>이 모델과 연결된 학습 데이터셋</span>
                      {datasetChips.length > 0 && (
                        <span className="flex flex-wrap gap-1.5">
                          {datasetChips.slice(0, 6).map((c) => (
                            <span key={c} className="rounded-md bg-muted px-2 py-0.5 text-[13px] font-normal text-foreground/80">{c}</span>
                          ))}
                          {datasetChips.length > 6 && <span className={cn("px-1 py-0.5", TEXT.key)}>외 {datasetChips.length - 6}개</span>}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                        학습 데이터 자세히 보기 <ArrowRight aria-hidden className="size-4" />
                      </span>
                    </span>
                  </Link>
                </section>
              ) : (
                <section className={cn("rounded-xl border border-border bg-card p-6", TEXT.note)}>연결된 학습 데이터셋이 없습니다.</section>
              )}

            </div>
        </TabsContent>

        {/* ----------------------- TAB 2: 모델 세부 사항 ----------------------- */}
        <TabsContent value="details" className="flex min-w-0 flex-col gap-6 data-hidden:hidden">
          <h2 className="text-2xl font-bold tracking-tight">모델 세부 사항</h2>
          {/* 12-18 합침: 등록한 AASX 꾸러미의 첨부 목록 · 미리보기 · 내려받기(우리 0329 부품 · 사람 「매우 중요」) */}
          {live && (
            <div className="rounded-xl border border-border bg-card p-5 md:p-6">
              <AttachmentList versionId={live.registered.versionId} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-0 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
            <div className="min-w-0 p-5 md:p-6">
              <SectionTitle>모델 구성</SectionTitle>
              <dl className="mt-5 flex flex-col">
                <SpecRow label="알고리즘" value={model.architecture || NONE} />
                <SpecRow label="학습 방식" value={model.learningKind ?? NONE} />
                <SpecRow
                  label="프레임워크"
                  value={
                    runtime.note ? (
                      <>
                        {runtime.value}
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">{runtime.note}</span>
                      </>
                    ) : (
                      runtime.value || NONE
                    )
                  }
                />
                {runtime.python && <SpecRow label="파이썬" value={runtime.python} />}
                {runtime.accelerator && <SpecRow label="실행 장치" value={runtime.accelerator} />}
                <SpecRow label="모델 파일 형식" value={model.modelFileExtension || NONE} />
                <SpecRow label="모델 파일 크기" value={model.tree?.size ?? NONE} />
                <SpecRow
                  label="저장 위치"
                  value={<span className="break-all" title={model.storagePath}>{model.storagePath}</span>}
                />
              </dl>
            </div>
            <div className="hidden bg-border lg:block" />
            <div className="min-w-0 border-t border-border p-5 md:p-6 lg:border-t-0">
              <SectionTitle>하이퍼파라미터</SectionTitle>
              {model.hyperparameters.length === 0 ? (
                <p className={cn("mt-5", TEXT.note)}>등록된 하이퍼파라미터가 없습니다.</p>
              ) : (
                <dl className="mt-5 flex flex-col">
                  {model.hyperparameters.map((h) => (
                    <SpecRow key={h.label} label={h.label} value={h.value} />
                  ))}
                </dl>
              )}
            </div>
          </div>

          {/* Row 1: 입력 정보 | 출력 정보 */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="grid grid-cols-1 gap-0 lg:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
              <div className="min-w-0 p-5 md:p-6">
                <SectionTitle>입력 정보</SectionTitle>

                <dl className="mt-5 flex flex-col">
                  <SpecRow label="입력 형태" value={dataset?.dataType ?? model.dataType} />
                  <SpecRow label="데이터 명" value={dataset?.name ?? "—"} />
                </dl>

                <div className="mt-6">
                  {model.inputs.length === 0 ? (
                    <p className={TEXT.note}>등록된 입력 항목 정보가 없습니다.</p>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-border">
                      <Table className="w-full text-sm">
                        <TableHeader>
                          <TableRow className={cn("border-b border-border bg-muted/40 text-left", TEXT.key)}>
                            <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">입력 항목</TableHead>
                            <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">크기</TableHead>
                            <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">설명</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {model.inputs.map((input) => (
                            <TableRow key={input.name} className="border-b border-border/60 last:border-0">
                              <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.value)}>{input.name}</TableCell>
                              <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.value)}>{input.shape}</TableCell>
                              <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.body)}>{input.description}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>

              <div className="hidden bg-border lg:block" />

              <div className="min-w-0 border-t border-border p-5 md:p-6 lg:border-t-0">
                <SectionTitle>출력 정보</SectionTitle>

                <dl className="mt-5 flex flex-col">
                  <SpecRow label="출력 형태" value={outputFormat} />
                  <SpecRow label="출력 항목" value={outputItems} />
                </dl>

                <div className="mt-6 overflow-hidden rounded-xl border border-border">
                  <Table className="w-full text-sm">
                    <TableHeader>
                      <TableRow className={cn("border-b border-border bg-muted/40 text-left", TEXT.key)}>
                        <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">항목</TableHead>
                        <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">차원</TableHead>
                        <TableHead className="px-3 py-2 font-normal text-muted-foreground whitespace-normal wrap-anywhere">결과</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {model.outputs.map((output) => (
                        <TableRow key={output.name} className="border-b border-border/60 last:border-0">
                          <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.value)}>{output.name}</TableCell>
                          <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.value)}>{output.shape}</TableCell>
                          <TableCell className={cn("px-3 py-2 whitespace-normal wrap-anywhere", TEXT.body)}>{output.description}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: 학습 결과 상세 */}
          <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-2">
            <div className="flex flex-col gap-5 p-6 md:p-8">
              <SectionTitle>학습 결과 상세</SectionTitle>

              {measured.length === 0 ? (
                <p className={TEXT.note}>측정된 성능 수치가 없습니다.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {measured.map((metric) => (
                    <div key={metric.label} className="flex items-center justify-between gap-6 rounded-xl border border-border p-4">
                      <span className={cn("inline-flex items-center gap-1.5", TEXT.key)}>{metricShortName(metric.label)}<MetricHelp label={metric.label} /></span>
                      <div className="shrink-0 text-2xl font-semibold tabular-nums text-primary">{metric.value}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-5 border-t border-border p-6 md:p-8 lg:border-l lg:border-t-0">
              <SectionTitle>학습 결과 그래프</SectionTitle>

              <p className={TEXT.note}>등록된 학습 결과 그래프가 없습니다.</p>
            </div>
          </div>
        </TabsContent>

        {/* ----------------------- TAB 3: 버전 히스토리 ----------------------- */}
        <TabsContent value="history" className="flex min-w-0 flex-col gap-6 data-hidden:hidden">
          <h2 className="text-2xl font-bold tracking-tight">버전 히스토리</h2>
          <Card className="overflow-hidden">
            <CardContent className="grid grid-cols-1 p-0 lg:grid-cols-[1fr_1px_1fr]">
              {/* 모델 트리 */}
              <div className="flex flex-col gap-5 p-6 md:p-8">
                <SectionTitle>모델 트리</SectionTitle>
                {model.tree ? (
                  <Lineage root={model.tree} />
                ) : (
                  <p className={TEXT.note}>모델 트리 정보가 없습니다.</p>
                )}
              </div>

              <div className="hidden lg:block bg-border" />

              {/* 버전 관리 정보 */}
              <div className="flex flex-col gap-5 p-6 md:p-8">
                <SectionTitle>버전 관리</SectionTitle>

                <dl className="flex flex-col">
                  <SpecRow label="현재 버전" value={model.version} />
                  <SpecRow label="최종 업데이트" value={<span className="tabular-nums">{lastUpdated}</span>} />
                </dl>

                <Separator />

                <div className="flex flex-col gap-4">
                  <h4 className="text-sm font-semibold text-foreground">변경 이력</h4>

                  <div className="flex flex-col gap-3">
                    {model.versions.map((version) => (
                      <div
                        key={version.version}
                        className="rounded-xl border border-border p-4"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <span className={TEXT.value}>{version.version}</span>
                          <span className={cn("tabular-nums", TEXT.key)}>
                            {version.date}
                          </span>
                        </div>

                        <p className={cn("mt-2", TEXT.body)}>
                          {version.changes}
                        </p>

                        <p className={cn("mt-2", TEXT.key)}>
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
