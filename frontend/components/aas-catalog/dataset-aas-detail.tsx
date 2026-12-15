import Link from "next/link"
import { ArrowRight, Boxes, CheckCircle2, Download, FileJson, Network, XCircle } from "lucide-react"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusTag } from "@/components/works/primitives"
import { catalogAasUrl, downloadUrl } from "@/lib/api/dataset-orchestration"
import { DECISION_LABEL, ROLE_LABEL, VALIDATION_LABEL, type DatasetAasView } from "@/lib/aas-catalog/dataset-aas"
import { hubAnchor } from "@/lib/aas-catalog/graph"
import { aasLabel, platformVersionId } from "@/lib/aas-catalog/group"
import type { DatasetAasSummary } from "@/lib/aas-catalog/types"

import { formatBytes, formatDateTime } from "./parts"

export function DatasetAasDetail({
  datasetId,
  view,
  summary,
  rawJson,
}: {
  datasetId: string
  view: DatasetAasView
  summary: DatasetAasSummary | null
  rawJson: string
}) {
  const modelAasId = view.targetModel?.modelAasId ?? view.derivedFrom ?? summary?.modelAasId ?? null
  const modelAas = modelAasId ? aasLabel(modelAasId) : null
  const platformId = view.targetModel?.platformModelId ?? summary?.platformModelId ?? null
  const versionId = platformVersionId(platformId)
  const title = view.idShort ?? summary?.name ?? datasetId

  return (
    <>
      <PageHeader
        eyebrow="DATASET AAS"
        title={title}
        description={view.description ?? summary?.description ?? undefined}
        breadcrumb={[{ label: "홈", href: "/" }, { label: "AAS 카탈로그", href: "/aas" }, { label: title }]}
        width="wide"
        actions={
          <>
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={catalogAasUrl(datasetId)} download={`${datasetId}-aas.json`} />}
            >
              <FileJson data-icon="inline-start" />
              aas.json 내려받기
            </Button>
            <Button nativeButton={false} render={<a href={downloadUrl(datasetId)} />}>
              <Download data-icon="inline-start" />
              데이터 내려받기
            </Button>
          </>
        }
      />
      <PageContainer width="wide">
        {/* 이 데이터셋 AAS 가 기대는 모델 AAS */}
        <section className="signal-highlight flex flex-col gap-3 rounded-2xl p-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Boxes aria-hidden className="mt-0.5 size-6 shrink-0 text-[color:var(--chart-4)]" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">이 데이터셋 AAS 가 기준으로 삼는 모델 AAS</p>
              <p className="text-lg font-semibold">
                {modelAas ? modelAas.label : "모델 AAS 정보 없음"}
                {modelAas?.version && (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">버전 {modelAas.version}</span>
                )}
              </p>
              {modelAasId && <p className="break-all font-mono text-xs text-muted-foreground">{modelAasId}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {modelAasId && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={`/aas#${hubAnchor(modelAasId)}`} />}
              >
                카탈로그에서 보기
              </Button>
            )}
            {versionId !== null && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={`/models/reg-${versionId}`} />}
              >
                대상 모델 버전 열기
              </Button>
            )}
            {modelAasId && (
              <Button
                size="sm"
                nativeButton={false}
                render={<Link href={`/aas/graph?hub=${encodeURIComponent(modelAasId)}`} />}
              >
                <Network data-icon="inline-start" />
                관계 보기
              </Button>
            )}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>데이터셋 정보</CardTitle>
              <CardDescription>AIDatasetForManufacturing</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <Row label="행 수" value={view.info.recordCount?.toLocaleString("ko-KR")} />
                <Row label="열 수" value={view.info.columnCount?.toString()} />
                <Row label="파일 형식" value={view.info.fileType} />
                <Row label="정답 열" value={view.info.targetVariable} />
                <Row
                  label="학습 방식"
                  value={view.info.labelKind ? LABEL_KIND[view.info.labelKind] ?? view.info.labelKind : null}
                />
                <Row label="수집 기간" value={view.info.collectionPeriod} />
                <Row label="만든 때" value={formatDateTime(view.info.createdAt)} />
                <Row label="AAS 식별자" value={view.aasId} mono />
                <Row label="저장 위치" value={view.info.storage} mono />
              </dl>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>데이터가 만들어진 길</CardTitle>
              <CardDescription>DataLineage · 원천 데이터에서 AI-Ready 데이터까지</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
                <LayerBox
                  step="①"
                  title="원천 데이터"
                  uri={view.layers.legacy?.uri ?? null}
                  lines={[
                    view.layers.legacy?.fileCount != null ? `파일 ${view.layers.legacy.fileCount}개` : null,
                    view.layers.legacy?.totalBytes != null ? formatBytes(view.layers.legacy.totalBytes) : null,
                  ]}
                />
                <Arrow />
                <LayerBox
                  step="②"
                  title="표준 데이터"
                  uri={view.layers.standard?.uri ?? null}
                  lines={[
                    view.layers.standard?.recordCount != null
                      ? `${view.layers.standard.recordCount.toLocaleString("ko-KR")}행`
                      : null,
                    "열 맞추기 · 공통 전처리",
                  ]}
                />
                <Arrow />
                <LayerBox
                  step="③"
                  title="AI-Ready 데이터"
                  uri={view.layers.aiReady?.uri ?? null}
                  lines={[
                    view.layers.aiReady?.recordCount != null
                      ? `${view.layers.aiReady.recordCount.toLocaleString("ko-KR")}행`
                      : null,
                    "특화 전처리 · aas.json",
                  ]}
                  strong
                />
              </ol>
              {view.validation && (
                <div className="mt-5 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">검증</h3>
                    {view.validation.passed === null ? null : view.validation.passed ? (
                      <StatusTag tone="success">통과</StatusTag>
                    ) : (
                      <StatusTag tone="danger">통과 못 함</StatusTag>
                    )}
                  </div>
                  <ul className="flex flex-wrap gap-1.5">
                    {view.validation.checks.map((c) => (
                      <li key={c.key}>
                        <Badge variant="outline" className="gap-1">
                          {c.ok ? (
                            <CheckCircle2 aria-hidden className="text-success" />
                          ) : (
                            <XCircle aria-hidden className="text-destructive" />
                          )}
                          {VALIDATION_LABEL[c.key] ?? c.key}
                          <span className="sr-only">{c.ok ? "통과" : "통과 못 함"}</span>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>열 구조</CardTitle>
            <CardDescription>
              DataSchema · 열마다 모델 AAS 의 입력 · 출력 정의(semanticId)를 가리킵니다. 이 연결이 데이터셋과 모델을
              잇는 근거입니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {view.columns.length === 0 ? (
              <p className="text-sm text-muted-foreground">열 구조가 적혀 있지 않습니다.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>열 이름</TableHead>
                      <TableHead>역할</TableHead>
                      <TableHead>뜻</TableHead>
                      <TableHead>자료형 · 단위</TableHead>
                      <TableHead>원천 열</TableHead>
                      <TableHead>값 범위</TableHead>
                      <TableHead>모델 쪽 정의</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {view.columns.map((c) => (
                      <TableRow key={c.key}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell>
                          {c.role ? (
                            <StatusTag tone={c.role === "target" ? "warning" : "progress"}>
                              {ROLE_LABEL[c.role] ?? c.role}
                            </StatusTag>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>{c.concept ?? "—"}</TableCell>
                        <TableCell className="text-xs">
                          {c.dataType ?? "—"}
                          {c.unit ? ` · ${c.unit}` : ""}
                          {c.unitConversion ? (
                            <span className="block text-muted-foreground">변환: {c.unitConversion}</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs">{c.sourceColumn ?? "—"}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{metricText(c.metric)}</TableCell>
                        <TableCell className="max-w-[14rem] text-xs">
                          {c.semanticId ? (
                            <span title={c.semanticId} className="block truncate text-muted-foreground">
                              {semanticShort(c.semanticId)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {view.spec && (
          <Card>
            <CardHeader>
              <CardTitle>열 맞추기 기록</CardTitle>
              <CardDescription>
                MappingSpecification · 명세 {view.spec.specId ?? "—"}
                {view.spec.specVersion ? ` · ${view.spec.specVersion}판` : ""}
                {view.spec.parentSpecId ? ` · 이전 명세 ${view.spec.parentSpecId}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {view.spec.decisions.length === 0 ? (
                <p className="text-sm text-muted-foreground">기록된 결정이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>모델 입력 · 출력</TableHead>
                        <TableHead>원천 열</TableHead>
                        <TableHead>결정</TableHead>
                        <TableHead>확인한 차이</TableHead>
                        <TableHead>결정한 때</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {view.spec.decisions.map((d) => (
                        <TableRow key={d.column}>
                          <TableCell className="font-medium">{d.column}</TableCell>
                          <TableCell>{d.sourceColumn ?? "—"}</TableCell>
                          <TableCell>{d.decision ? DECISION_LABEL[d.decision] ?? d.decision : "—"}</TableCell>
                          <TableCell className="text-xs">{d.mismatches ?? "—"}</TableCell>
                          <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                            {formatDateTime(d.decidedAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>AAS 원문</CardTitle>
            <CardDescription>RustFS ai-ready 버킷에 저장된 aas.json 그대로입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            <details className="group rounded-xl border bg-muted/40">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium select-none">펼쳐 보기</summary>
              <pre className="max-h-[32rem] overflow-auto border-t px-4 py-3 font-mono text-xs leading-relaxed">
                {rawJson}
              </pre>
            </details>
          </CardContent>
        </Card>
      </PageContainer>
    </>
  )
}

const LABEL_KIND: Record<string, string> = {
  Regression: "회귀",
  Classification: "분류",
  Detection: "탐지",
  Segmentation: "분할",
}

function Row({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "min-w-0 break-all font-mono text-xs" : "min-w-0"}>{value || "—"}</dd>
    </>
  )
}

function LayerBox({
  step,
  title,
  uri,
  lines,
  strong,
}: {
  step: string
  title: string
  uri: string | null
  lines: (string | null)[]
  strong?: boolean
}) {
  return (
    <li
      className={
        strong
          ? "signal-highlight flex min-w-0 flex-col gap-1 rounded-xl p-3"
          : "flex min-w-0 flex-col gap-1 rounded-xl border border-[color:var(--signal-line)] bg-card p-3"
      }
    >
      <p className="text-sm font-semibold">
        <span className="mr-1 text-primary">{step}</span>
        {title}
      </p>
      {lines.filter(Boolean).map((l) => (
        <p key={l} className="text-xs text-muted-foreground">
          {l}
        </p>
      ))}
      <p className="mt-auto break-all pt-1 font-mono text-[11px] text-muted-foreground">{uri ?? "위치 정보 없음"}</p>
    </li>
  )
}

function Arrow() {
  return (
    <li aria-hidden className="hidden items-center justify-center md:flex">
      <ArrowRight className="size-4 text-muted-foreground" />
    </li>
  )
}

/** "Min=8.96, Max=12.85, Mean=9.9, Missing=0" → "8.96 ~ 12.85 · 평균 9.9 · 빈 값 0" */
function metricText(m: string | null): string {
  if (!m) return "—"
  const kv = Object.fromEntries(
    m.split(",").map((p) => {
      const [k, ...v] = p.split("=")
      return [k.trim().toLowerCase(), v.join("=").trim()]
    }),
  )
  if (!kv.min && !kv.max) return m
  return [
    `${kv.min ?? "?"} ~ ${kv.max ?? "?"}`,
    kv.mean ? `평균 ${kv.mean}` : null,
    kv.missing ? `빈 값 ${kv.missing}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** https://…/AIModelNameplateForManufacturing/Inputs/DimensionN/1/0 → 모델 정보 · 입력 */
function semanticShort(id: string): string {
  if (/\/Inputs\//i.test(id)) return "모델 정보 · 입력"
  if (/\/Outputs\//i.test(id)) return "모델 정보 · 출력"
  const parts = id.split(/[/:#]/).filter(Boolean)
  return parts.slice(-3).join("/")
}
