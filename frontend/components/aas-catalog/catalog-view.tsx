import Link from "next/link"
import { ArrowRight, Boxes, Database, FileStack, GitFork, Layers, Network } from "lucide-react"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hubAnchor } from "@/lib/aas-catalog/graph"
import { UNLINKED_HUB } from "@/lib/aas-catalog/group"
import type { AasCatalog, AasHub } from "@/lib/aas-catalog/types"

import { formatDateTime, SourceAlerts } from "./parts"

const FLOW = [
  { label: "원천 데이터", note: "올린 그대로" },
  { label: "표준 데이터", note: "열 맞추기 · 공통 전처리" },
  { label: "데이터셋 AAS", note: "AI-Ready + aas.json" },
  { label: "모델 AAS", note: "기준", strong: true },
  { label: "학습 조합 · 모델 버전", note: "학습과 그 결과" },
]

export function AasCatalogView({ catalog }: { catalog: AasCatalog }) {
  const { hubs } = catalog
  const linked = hubs.filter((h) => h.aasId !== UNLINKED_HUB)
  const count = {
    modelAas: linked.length,
    datasetAas: hubs.reduce((s, h) => s + h.datasetAas.length, 0),
    pairs: hubs.reduce((s, h) => s + h.pairs.length, 0),
    versions: hubs.reduce((s, h) => s + h.models.reduce((t, m) => t + Math.max(1, m.versions.length), 0), 0),
  }

  return (
    <>
      <PageHeader
        eyebrow="AAS CATALOG"
        title="AAS 카탈로그"
        description="AI Works 는 모델 AAS 를 기준으로 데이터셋과 모델을 관리합니다. 모델 AAS 하나에 그 모델을 위해 만든 데이터셋 AAS, 학습 조합, 모델 버전이 함께 달립니다."
        breadcrumb={[{ label: "홈", href: "/" }, { label: "AAS 카탈로그" }]}
        actions={
          <Button nativeButton={false} render={<Link href="/aas/graph" />}>
            <Network data-icon="inline-start" />
            관계 보기
          </Button>
        }
      />
      <PageContainer>
        <SourceAlerts sources={catalog.sources} />

        <section aria-label="AAS 로 관리하는 흐름" className="signal-panel rounded-2xl p-5 md:p-6">
          <ol className="flex flex-col gap-2 md:flex-row md:items-stretch md:gap-0">
            {FLOW.map((s, i) => (
              <li key={s.label} className="flex items-center gap-2 md:flex-1">
                <div
                  className={
                    s.strong
                      ? "signal-highlight flex-1 rounded-xl px-3 py-2.5 text-center"
                      : "flex-1 rounded-xl border border-[color:var(--signal-line)] bg-card px-3 py-2.5 text-center"
                  }
                >
                  <p className={s.strong ? "text-sm font-semibold text-primary" : "text-sm font-semibold"}>{s.label}</p>
                  <p className="text-xs text-muted-foreground">{s.note}</p>
                </div>
                {i < FLOW.length - 1 && (
                  <ArrowRight aria-hidden className="hidden size-4 shrink-0 text-muted-foreground md:mx-1 md:block" />
                )}
              </li>
            ))}
          </ol>
          <dl className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat icon={<Boxes />} label="모델 AAS" value={count.modelAas} />
            <Stat icon={<Database />} label="데이터셋 AAS" value={count.datasetAas} />
            <Stat icon={<GitFork />} label="학습 조합" value={count.pairs} />
            <Stat icon={<Layers />} label="모델 버전" value={count.versions} />
          </dl>
        </section>

        {hubs.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileStack />
              </EmptyMedia>
              <EmptyTitle>아직 AAS 가 없습니다</EmptyTitle>
              <EmptyDescription>
                AI 자산 등록에서 모델 AAS 를 올리거나, AI 학습에서 데이터를 준비하면 여기에 나타납니다.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          hubs.map((h) => <HubCard key={h.aasId || "unlinked"} hub={h} />)
        )}
      </PageContainer>
    </>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[color:var(--signal-line)] bg-card px-4 py-3">
      <span className="text-primary [&_svg]:size-5" aria-hidden>
        {icon}
      </span>
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-xl font-bold tabular-nums">{value}</dd>
      </div>
    </div>
  )
}

function HubCard({ hub }: { hub: AasHub }) {
  const unlinked = hub.aasId === UNLINKED_HUB
  return (
    <Card id={hubAnchor(hub.aasId)} className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          <Boxes aria-hidden className="size-5 text-[color:var(--chart-4)]" />
          {hub.label}
          {hub.versionLabel && <Badge variant="secondary">버전 {hub.versionLabel}</Badge>}
          {!unlinked && <Badge variant="outline">모델 AAS</Badge>}
        </CardTitle>
        <CardDescription className="break-all font-mono text-xs">
          {unlinked ? "학습 조합이나 대상 모델 AAS 가 없어 어느 모델 AAS 에도 묶이지 않은 것들입니다." : hub.aasId}
        </CardDescription>
        {!unlinked && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href={`/aas/graph?hub=${encodeURIComponent(hub.aasId)}`} />}
            >
              <Network data-icon="inline-start" />이 AAS 관계 보기
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          <LinkList
            title="등록 모델"
            empty="이 AAS 로 등록한 모델이 없습니다."
            items={hub.models.map((m) => ({
              key: `m${m.aiModelId}`,
              href: `/models/reg-${m.firstVersionId}`,
              label: m.name,
              extra: (
                <span className="flex flex-wrap gap-1">
                  {(m.versions.length ? m.versions : [{ versionId: m.firstVersionId, version: "?" }]).map((v) => (
                    <Badge key={v.versionId} variant="outline" render={<Link href={`/models/reg-${v.versionId}`} />}>
                      버전 {v.version}
                    </Badge>
                  ))}
                </span>
              ),
            }))}
          />
          <LinkList
            title="학습 조합"
            empty="이 AAS 로 묶은 학습 조합이 없습니다."
            items={hub.pairs.map((p) => ({
              key: `p${p.compositionId}`,
              href: `/pairs/regp-${p.compositionId}`,
              label: `${p.modelName} + ${p.datasetName}`,
            }))}
          />
          <LinkList
            title="등록 데이터셋"
            empty="학습 조합에 묶인 데이터셋이 없습니다."
            items={hub.registeredDatasets.map((d) => ({
              key: `d${d.aiDatasetId}`,
              href: `/datasets/regd-${d.aiDatasetId}`,
              label: d.name,
              extra: d.productAasId ? (
                <span className="break-all font-mono text-[11px] text-muted-foreground">{d.productAasId}</span>
              ) : null,
            }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">이 모델용 데이터셋 AAS</h3>
            <span className="text-xs text-muted-foreground">AI-Ready 데이터 · {hub.datasetAas.length}개</span>
          </div>
          {hub.datasetAas.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              아직 이 모델용으로 만든 데이터셋 AAS 가 없습니다. AI 학습의 데이터 준비 단계를 마치면 만들어집니다.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>데이터셋 AAS</TableHead>
                    <TableHead className="text-right">행 수</TableHead>
                    <TableHead>입력 · 정답 열</TableHead>
                    <TableHead>만든 때</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {hub.datasetAas.map((d) => (
                    <TableRow key={d.datasetId}>
                      <TableCell className="max-w-[16rem]">
                        <Link
                          href={`/aas/datasets/${encodeURIComponent(d.datasetId)}`}
                          className="block truncate font-medium text-primary hover:underline"
                        >
                          {d.name}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {d.specVersion ? `열 맞추기 결과 버전 ${d.specVersion}` : d.datasetId}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {d.recordCount === null ? "—" : d.recordCount.toLocaleString("ko-KR")}
                      </TableCell>
                      <TableCell className="text-xs">
                        입력 {d.inputFeatures.length}개{d.targetVariable ? ` · 정답 ${d.targetVariable}` : ""}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(d.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function LinkList({
  title,
  empty,
  items,
}: {
  title: string
  empty: string
  items: {
    key: string
    href: string
    label: string
    extra?: React.ReactNode
  }[]
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((it) => (
            <li
              key={it.key}
              className="flex flex-col gap-1 rounded-lg border border-[color:var(--signal-line)] bg-card px-3 py-2"
            >
              <Link href={it.href} className="truncate text-sm font-medium hover:text-primary hover:underline">
                {it.label}
              </Link>
              {it.extra}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
